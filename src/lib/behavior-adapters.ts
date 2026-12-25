import {
  ApiDailyBannerMetricDto,
  ApiDailyCampaignMetricDto,
  ApiDailyFunnelMetricDto,
  ApiDailyProductMetricDto,
  ApiDailySearchMetricDto,
  ApiDailyWebVitalDto,
  ApiUserActivityDto,
  BannerCampaignRoasExtraction,
  BannerSlotRoasRow,
  BehaviorDeviceFilter,
  BehaviorRange,
  CampaignAttributionRow,
  CatalogGapExtraction,
  CheckoutFrictionRow,
  FunnelExtraction,
  FunnelStep,
  MerchandisingExtraction,
  MerchandisingFocusMode,
  PricingPromoExtraction,
  PricingStrategySegmentRow,
  ProductMerchandisingRow,
  PromoEffectivenessRow,
  UserActivityEvent,
  UserBehaviorSegmentFilter,
  UserBehaviorSummary,
  WebVitalsExtraction,
  WebVitalsRow,
  ZeroResultFilterRow,
  ZeroResultSearchRow,
} from '@/types/behavior';
import { diagnoseMerchandisingRow } from '@/lib/behavior-analytics';

const RANGE_TO_DAYS: Record<BehaviorRange, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

const CHECKOUT_STEP_LABELS: Record<number, string> = {
  0: 'دروازه احراز هویت (auth_gate)',
  1: 'اطلاعات ارسال و آدرس',
  2: 'شیوه ارسال و زمان تحویل',
  3: 'بازبینی نهایی و پرداخت',
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function pct(num: number, den: number): number {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return 0;
  return round2((num / den) * 100);
}

function normalizeDevice(raw?: string | null): 'mobile' | 'desktop' | 'tablet' | 'unknown' {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'mobile') return 'mobile';
  if (v === 'desktop') return 'desktop';
  if (v === 'tablet') return 'tablet';
  return 'unknown';
}

function matchesDeviceFilter(device: string | undefined | null, filter?: BehaviorDeviceFilter): boolean {
  if (!filter || filter === 'all') return true;
  return normalizeDevice(device) === filter;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const weight = idx - lo;
  return sorted[lo] * (1 - weight) + sorted[hi] * weight;
}

/**
 * Converts a UI preset ('7d' | '30d' | '90d') into UTC ISO query bounds expected by
 * RetailEcommerce ActivityController ([FromQuery] DateTime? fromDate, DateTime? toDate).
 */
export function rangeToUtcDateWindow(
  range: BehaviorRange,
  now: Date = new Date(),
): { fromDate: string; toDate: string } {
  const days = RANGE_TO_DAYS[range] ?? 7;
  const toUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999),
  );
  const fromUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (days - 1), 0, 0, 0, 0),
  );
  return {
    fromDate: fromUtc.toISOString(),
    toDate: toUtc.toISOString(),
  };
}

export function parseActivityMetadata(metadataJson?: string | null): Record<string, unknown> {
  if (!metadataJson || typeof metadataJson !== 'string') return {};
  try {
    const parsed = JSON.parse(metadataJson);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function readString(meta: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const val = meta[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  }
  return undefined;
}

function readNumber(meta: Record<string, unknown>, ...keys: string[]): number | undefined {
  for (const key of keys) {
    const val = meta[key];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const n = Number(val);
      if (Number.isFinite(n)) return n;
    }
  }
  return undefined;
}

function readBool(meta: Record<string, unknown>, ...keys: string[]): boolean | undefined {
  for (const key of keys) {
    const val = meta[key];
    if (typeof val === 'boolean') return val;
    if (val === 'true') return true;
    if (val === 'false') return false;
  }
  return undefined;
}

export function extractReferrerDomain(referrer?: string | null): string | undefined {
  if (!referrer || !referrer.trim()) return undefined;
  const trimmed = referrer.trim();
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.replace(/^www\./i, '').trim();
    return host || undefined;
  } catch {
    const cleaned = trimmed.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0]?.trim();
    return cleaned || undefined;
  }
}

export function formatShortAnonymousId(id?: string | null): string {
  if (!id || !id.trim()) return 'anon-—';
  const trimmed = id.trim();
  if (trimmed.toLowerCase().startsWith('anon-')) {
    return trimmed.slice(0, 12);
  }
  return `anon-${trimmed.slice(0, 8)}`;
}

export function isAnonymousHighIntent(u: Pick<UserBehaviorSummary, 'isAnonymous' | 'productViews' | 'addToCartCount' | 'checkoutStartCount'>): boolean {
  return Boolean(u.isAnonymous) && (u.productViews >= 2 || u.addToCartCount > 0 || u.checkoutStartCount > 0);
}

export function inferRouteGroupFromPath(path?: string | null): string {
  if (!path || path === '/') return 'home';
  const p = path.trim().toLowerCase();
  if (p.startsWith('/product/')) return 'product';
  if (p.startsWith('/category/')) return 'category';
  if (p.startsWith('/basket')) return 'basket';
  if (p.startsWith('/checkout')) return 'checkout';
  if (p.startsWith('/order-complete')) return 'order_complete';
  if (p.startsWith('/compare')) return 'compare';
  if (p.startsWith('/wishlist') || p.startsWith('/user/favorites')) return 'wishlist';
  if (p.startsWith('/auth/')) return 'auth';
  if (p.startsWith('/user/')) return 'account';
  return 'other';
}

export function buildFilterSignature(meta: Record<string, unknown>): string {
  const parts: string[] = [];
  const brands = readString(meta, 'brands');
  const attrKeys = readString(meta, 'attrKeys', 'attributes');
  const inStock = readBool(meta, 'inStock');
  const discounted = readBool(meta, 'discounted');
  const express = readBool(meta, 'express');
  const priceMin = readNumber(meta, 'priceMin');
  const priceMax = readNumber(meta, 'priceMax');
  const sellerRating = readNumber(meta, 'sellerRating');
  const sort = readString(meta, 'sort');

  if (brands) parts.push(`برند: ${brands}`);
  if (attrKeys) parts.push(`ویژگی‌ها: ${attrKeys}`);
  if (inStock) parts.push('فقط موجود');
  if (discounted) parts.push('تخفیف‌دار');
  if (express) parts.push('ارسال فوری');
  if (priceMin !== undefined || priceMax !== undefined) {
    parts.push(`قیمت: ${priceMin ?? 0} تا ${priceMax ?? '∞'}`);
  }
  if (sellerRating !== undefined && sellerRating > 0) parts.push(`امتیاز فروشنده ≥ ${sellerRating}`);
  if (sort) parts.push(`مرتب‌سازی: ${sort}`);
  return parts.join(' • ');
}

/**
 * Maps a raw RetailEcommerce UserActivityDto + bazaar-azad MetadataJson payload
 * into the typed UserActivityEvent rendered by store-panel timelines & explorers.
 */
export function mapApiActivityToEvent(dto: ApiUserActivityDto): UserActivityEvent {
  const meta = parseActivityMetadata(dto.metadataJson);
  const eventType = (dto.eventType || dto.action || 'unknown').trim().toLowerCase();
  const entityType = dto.entityType?.trim().toLowerCase() ?? undefined;
  const entityId = dto.entityId?.trim() || undefined;

  const isProductEntity =
    entityType === 'product' ||
    eventType.startsWith('product_') ||
    eventType === 'add_to_cart' ||
    eventType === 'remove_from_cart' ||
    eventType === 'update_cart_qty' ||
    eventType === 'wishlist_toggle' ||
    eventType === 'compare_toggle';

  const resultCount = readNumber(meta, 'resultCount', 'resultsCount') ?? dto.quantity ?? undefined;
  const explicitZero = readBool(meta, 'isZeroResult', 'zeroResults');
  const isZeroResult =
    explicitZero === true ||
    ((eventType === 'search_performed' || eventType === 'search' || eventType === 'filter_applied') &&
      resultCount === 0);

  const checkoutStep =
    readNumber(meta, 'step') ??
    (entityType === 'checkout' && entityId !== undefined && Number.isFinite(Number(entityId))
      ? Number(entityId)
      : undefined);

  const stepNameRaw = readString(meta, 'stepName');
  const stepLabel =
    stepNameRaw || (checkoutStep !== undefined ? CHECKOUT_STEP_LABELS[checkoutStep] : undefined);

  const frictionStage = readString(meta, 'stage');
  const frictionField = readString(meta, 'invalidField', 'field') ?? frictionStage;
  const frictionReason =
    readString(meta, 'reason', 'error') ??
    (frictionStage === 'submit'
      ? 'خطای ثبت نهایی سفارش'
      : frictionStage === 'validation'
      ? 'خطای اعتبارسنجی فرم تسویه'
      : undefined);

  const codeLen = readNumber(meta, 'codeLength');
  const promoCode =
    readString(meta, 'code', 'promoCode') ??
    (eventType === 'promo_code_attempt' && codeLen !== undefined
      ? `کد (${codeLen} کاراکتر)`
      : undefined);
  const promoSuccess = readBool(meta, 'applied', 'success');

  const searchQuery =
    readString(meta, 'query', 'term', 'keyword', 'q') ??
    (entityType === 'search' ? entityId : undefined);

  const filterAttributes =
    eventType === 'filter_applied' ? buildFilterSignature(meta) || undefined : undefined;

  const dwellMs =
    readNumber(meta, 'dwellMs') ??
    (eventType === 'page_leave' || eventType === 'product_engagement'
      ? dto.value ?? undefined
      : undefined);

  return {
    id: String(dto.id || dto.eventId || `${eventType}-${dto.occurredAtUtc}`),
    eventId: dto.eventId || undefined,
    userId: dto.userId || undefined,
    anonymousId: dto.anonymousId || undefined,
    sessionId: dto.sessionId || undefined,
    platform: dto.platform || undefined,
    eventType,
    timestamp: dto.occurredAtUtc || dto.createdTime || new Date().toISOString(),
    deviceType: normalizeDevice(dto.deviceType),
    ipAddress: dto.ipAddress || readString(meta, 'ipAddress') || undefined,
    ipMasked: dto.ipMasked || readString(meta, 'ipMasked') || undefined,
    userAgentFamily: dto.userAgentFamily || readString(meta, 'userAgentFamily') || undefined,
    viewport: dto.viewport || readString(meta, 'viewport') || undefined,
    referrer: dto.referrer || readString(meta, 'referrer') || undefined,
    firstReferrer: readString(meta, 'firstReferrer') || dto.referrer || readString(meta, 'referrer') || undefined,
    firstLandingPath: readString(meta, 'firstLandingPath', 'landingPath') || undefined,
    lastPath: readString(meta, 'lastPath') || dto.path || undefined,
    firstSeenAt: readString(meta, 'firstSeenAt') || undefined,
    isStitchedFromAnonymous:
      dto.isStitchedFromAnonymous ?? readBool(meta, 'isStitchedFromAnonymous') ?? undefined,
    path: dto.path || undefined,
    routeGroup: readString(meta, 'routeGroup', 'route') ?? inferRouteGroupFromPath(dto.path),
    entityType,
    entityId,
    productId: isProductEntity && entityId ? entityId : undefined,
    productName: readString(meta, 'productName', 'title') ?? (isProductEntity && entityId ? `محصول #${entityId}` : undefined),
    categoryName: readString(meta, 'category', 'categorySlug', 'categoryName'),
    brand: readString(meta, 'brand'),
    variantName: readString(meta, 'variantName'),
    optionName: readString(meta, 'optionName'),
    checkoutStep,
    stepLabel,
    frictionField,
    frictionReason,
    searchQuery,
    filterAttributes,
    isZeroResult: isZeroResult || undefined,
    inStock: readBool(meta, 'inStock'),
    hasIntroduction: readBool(meta, 'hasIntroduction'),
    pricingStrategy: readString(meta, 'pricingStrategy')?.toLowerCase(),
    bannerId: entityType === 'banner' ? entityId : undefined,
    bannerSlot: readString(meta, 'slot', 'placement'),
    bannerPosition: readString(meta, 'position'),
    utmSource: dto.utmSource || readString(meta, 'utmSource') || undefined,
    utmCampaign: dto.utmCampaign || readString(meta, 'utmCampaign') || undefined,
    promoCode,
    promoSuccess,
    amount:
      typeof dto.value === 'number' &&
      eventType !== 'page_leave' &&
      eventType !== 'product_engagement' &&
      eventType !== 'web_vitals'
        ? dto.value
        : undefined,
    quantity: typeof dto.quantity === 'number' ? dto.quantity : undefined,
    dwellMs,
    scrollBucket: readNumber(meta, 'maxScrollBucket'),
    lcpMs: readNumber(meta, 'lcpMs'),
    ttfbMs: readNumber(meta, 'ttfbMs'),
    cls: readNumber(meta, 'cls'),
  };
}

// ---------------------------------------------------------------------------
// 1. Funnel Aggregation (DailyFunnelMetrics + optional raw checkout_step / friction)
// ---------------------------------------------------------------------------

export function aggregateFunnelFromDailyRows(
  rows: ApiDailyFunnelMetricDto[],
  deviceFilter: BehaviorDeviceFilter = 'all',
  rawCheckoutEvents: ApiUserActivityDto[] = [],
  rawFrictionEvents: ApiUserActivityDto[] = [],
): FunnelExtraction {
  const filtered = rows.filter((r) => matchesDeviceFilter(r.deviceType, deviceFilter));

  const totals = {
    all: { sessions: 0, pageViews: 0, productViews: 0, cart: 0, checkout: 0, purchase: 0, purchaseCount: 0, revenue: 0 },
    mobile: { sessions: 0, productViews: 0, cart: 0, checkout: 0, purchase: 0 },
    desktop: { sessions: 0, productViews: 0, cart: 0, checkout: 0, purchase: 0 },
  };

  for (const r of filtered) {
    const dev = normalizeDevice(r.deviceType);
    totals.all.sessions += r.sessions;
    totals.all.pageViews += r.pageViews;
    totals.all.productViews += r.productViews;
    totals.all.cart += r.addToCartSessions;
    totals.all.checkout += r.checkoutStepSessions;
    totals.all.purchase += r.purchaseSessions;
    totals.all.purchaseCount += r.purchaseCount;
    totals.all.revenue += r.purchaseRevenue;

    if (dev === 'mobile') {
      totals.mobile.sessions += r.sessions;
      totals.mobile.productViews += r.productViews;
      totals.mobile.cart += r.addToCartSessions;
      totals.mobile.checkout += r.checkoutStepSessions;
      totals.mobile.purchase += r.purchaseSessions;
    } else if (dev === 'desktop') {
      totals.desktop.sessions += r.sessions;
      totals.desktop.productViews += r.productViews;
      totals.desktop.cart += r.addToCartSessions;
      totals.desktop.checkout += r.checkoutStepSessions;
      totals.desktop.purchase += r.purchaseSessions;
    }
  }

  // Extract granular checkout steps (0..3) from bounded raw checkout_step events if present
  const stepSessions = new Map<number, { all: Set<string>; mobile: Set<string>; desktop: Set<string> }>();
  for (const dto of rawCheckoutEvents) {
    if (!matchesDeviceFilter(dto.deviceType, deviceFilter)) continue;
    const ev = mapApiActivityToEvent(dto);
    if (ev.checkoutStep === undefined) continue;
    const sid = dto.sessionId || `anon-${dto.id}`;
    const entry = stepSessions.get(ev.checkoutStep) ?? {
      all: new Set<string>(),
      mobile: new Set<string>(),
      desktop: new Set<string>(),
    };
    entry.all.add(sid);
    const dev = normalizeDevice(dto.deviceType);
    if (dev === 'mobile') entry.mobile.add(sid);
    else if (dev === 'desktop') entry.desktop.add(sid);
    stepSessions.set(ev.checkoutStep, entry);
  }

  const rawSteps: Array<{
    key: string;
    label: string;
    eventName: string;
    checkoutStep?: number;
    total: number;
    mobile: number;
    desktop: number;
    isEventCount?: boolean;
  }> = [];

  if (totals.all.sessions > 0 || totals.all.productViews > 0 || totals.all.purchase > 0) {
    rawSteps.push({
      key: 'session_start',
      label: 'شروع نشست فروشگاه',
      eventName: 'session_start',
      total: totals.all.sessions,
      mobile: totals.mobile.sessions,
      desktop: totals.desktop.sessions,
    });
    rawSteps.push({
      key: 'product_view',
      label: 'بازدید صفحه محصول (PDP)',
      eventName: 'product_view',
      total: totals.all.productViews,
      mobile: totals.mobile.productViews,
      desktop: totals.desktop.productViews,
      isEventCount: true,
    });
    rawSteps.push({
      key: 'add_to_cart',
      label: 'افزودن به سبد خرید',
      eventName: 'add_to_cart',
      total: totals.all.cart,
      mobile: totals.mobile.cart,
      desktop: totals.desktop.cart,
    });

    const hasGranularSteps = stepSessions.size > 0;
    if (hasGranularSteps) {
      for (const stepNum of [0, 1, 2, 3]) {
        const bucket = stepSessions.get(stepNum);
        if (!bucket || bucket.all.size === 0) continue;
        rawSteps.push({
          key: `checkout_step_${stepNum}`,
          label: CHECKOUT_STEP_LABELS[stepNum] ?? `مرحله ${stepNum} تسویه`,
          eventName: 'checkout_step',
          checkoutStep: stepNum,
          total: bucket.all.size,
          mobile: bucket.mobile.size,
          desktop: bucket.desktop.size,
        });
      }
    } else {
      rawSteps.push({
        key: 'checkout_step',
        label: 'ورود به مراحل تسویه حساب',
        eventName: 'checkout_step',
        total: totals.all.checkout,
        mobile: totals.mobile.checkout,
        desktop: totals.desktop.checkout,
      });
    }

    rawSteps.push({
      key: 'purchase',
      label: 'تکمیل سفارش و خرید',
      eventName: 'purchase',
      total: totals.all.purchase,
      mobile: totals.mobile.purchase,
      desktop: totals.desktop.purchase,
    });
  }

  const steps: FunnelStep[] = rawSteps.map((s, idx) => {
    if (idx === 0) {
      return {
        key: s.key,
        label: s.label,
        eventName: s.eventName,
        checkoutStep: s.checkoutStep,
        totalSessions: s.total,
        mobileSessions: s.mobile,
        desktopSessions: s.desktop,
        stepConversionPct: 100,
        dropOffCount: 0,
        dropOffPct: 0,
        isEventCount: s.isEventCount,
      };
    }
    const prev = rawSteps[idx - 1];
    // For event counts (like product_view which can exceed sessions), use sessions as baseline for drop-off safety
    const baseline = prev.isEventCount ? totals.all.sessions : prev.total;
    const conv = s.isEventCount
      ? pct(Math.min(s.total, baseline), baseline)
      : pct(s.total, baseline);
    const dropCount = s.isEventCount ? 0 : Math.max(0, baseline - s.total);
    const dropPct = s.isEventCount ? 0 : Math.max(0, round2(100 - conv));

    return {
      key: s.key,
      label: s.label,
      eventName: s.eventName,
      checkoutStep: s.checkoutStep,
      totalSessions: s.total,
      mobileSessions: s.mobile,
      desktopSessions: s.desktop,
      stepConversionPct: conv,
      dropOffCount: dropCount,
      dropOffPct: dropPct,
      isEventCount: s.isEventCount,
    };
  });

  // Compute authGatePassPct: step 1 sessions / step 0 sessions if granular steps exist, else checkout / cart
  const step0Count = stepSessions.get(0)?.all.size ?? 0;
  const step1Count = stepSessions.get(1)?.all.size ?? 0;
  const authGatePassPct =
    step0Count > 0
      ? Math.min(100, pct(step1Count, step0Count))
      : totals.all.cart > 0
      ? Math.min(100, pct(totals.all.checkout, totals.all.cart))
      : 0;

  // Aggregate checkout_friction events
  const frictionMap = new Map<
    string,
    {
      step: number;
      stepLabel: string;
      field: string;
      deviceType: 'mobile' | 'desktop' | 'all';
      errorCount: number;
      sessions: Set<string>;
      topReason?: string;
    }
  >();

  for (const dto of rawFrictionEvents) {
    if (!matchesDeviceFilter(dto.deviceType, deviceFilter)) continue;
    const ev = mapApiActivityToEvent(dto);
    const step = ev.checkoutStep ?? 1;
    const field = ev.frictionField || 'unknown';
    const rawDev = normalizeDevice(dto.deviceType);
    const dev: 'mobile' | 'desktop' | 'all' =
      rawDev === 'mobile' ? 'mobile' : rawDev === 'desktop' ? 'desktop' : 'all';
    const key = `${step}|${field}|${dev}`;
    const existing = frictionMap.get(key) ?? {
      step,
      stepLabel: CHECKOUT_STEP_LABELS[step] ?? `گام ${step}`,
      field,
      deviceType: dev,
      errorCount: 0,
      sessions: new Set<string>(),
      topReason: ev.frictionReason,
    };
    existing.errorCount += 1;
    if (dto.sessionId) existing.sessions.add(dto.sessionId);
    if (!existing.topReason && ev.frictionReason) existing.topReason = ev.frictionReason;
    frictionMap.set(key, existing);
  }

  const checkoutFriction: CheckoutFrictionRow[] = Array.from(frictionMap.values())
    .map((f) => ({
      step: f.step,
      stepLabel: f.stepLabel,
      field: f.field,
      deviceType: f.deviceType,
      errorCount: f.errorCount,
      affectedSessions: f.sessions.size || f.errorCount,
      abandonCount: f.sessions.size || f.errorCount,
      topReason: f.topReason,
    }))
    .sort((a, b) => b.errorCount - a.errorCount)
    .slice(0, 20);

  return {
    steps,
    overallConversionPct: pct(totals.all.purchase, totals.all.sessions),
    mobileConversionPct: pct(totals.mobile.purchase, totals.mobile.sessions),
    desktopConversionPct: pct(totals.desktop.purchase, totals.desktop.sessions),
    authGatePassPct,
    totalRevenue: totals.all.revenue,
    totalPurchases: totals.all.purchaseCount,
    checkoutFriction,
    hasGranularCheckoutSteps: stepSessions.size > 0,
  };
}

// ---------------------------------------------------------------------------
// 2. Product Merchandising Matrix (DailyProductMetrics + bounded PDP/variant metadata)
// ---------------------------------------------------------------------------

export function aggregateMerchandisingFromDailyRows(
  rows: ApiDailyProductMetricDto[],
  opts: {
    mode?: MerchandisingFocusMode;
    search?: string;
    page?: number;
    pageSize?: number;
    rawProductViews?: ApiUserActivityDto[];
    rawVariantSelects?: ApiUserActivityDto[];
    productCatalogLookup?: Map<string, { name?: string; categoryName?: string; imageUrl?: string; stockQuantity?: number; price?: number }>;
  } = {},
): MerchandisingExtraction {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.max(1, opts.pageSize ?? 20);

  // Merge multi-day DailyProductMetric rows by productId (fixes backend per-day duplicate rows)
  const map = new Map<string, ProductMerchandisingRow>();

  for (const r of rows) {
    const pid = String(r.productId).trim();
    if (!pid) continue;
    const catMeta = opts.productCatalogLookup?.get(pid);
    const existing = map.get(pid) ?? {
      productId: pid,
      productName: catMeta?.name || `محصول #${pid}`,
      categoryName: catMeta?.categoryName,
      coverImage: catMeta?.imageUrl,
      impressions: 0,
      clicks: 0,
      quickViews: 0,
      ctrPct: 0,
      views: 0,
      addToCarts: 0,
      removeFromCarts: 0,
      wishlistToggles: 0,
      addToCartRatePct: 0,
      purchases: 0,
      purchaseQuantity: 0,
      purchaseRatePct: 0,
      revenue: 0,
      uniqueSessions: 0,
      inStock: catMeta?.stockQuantity !== undefined ? catMeta.stockQuantity > 0 : true,
      oosVariantSelects: 0,
      hasIntroduction: false,
      pricingStrategy: undefined,
      unitPrice: catMeta?.price,
      lostRevenueEstimate: 0,
    };

    existing.impressions += r.impressions;
    existing.clicks += r.clicks;
    existing.quickViews += r.quickViews;
    existing.views += r.views;
    existing.addToCarts += r.addToCartCount;
    existing.removeFromCarts += r.removeFromCartCount;
    existing.wishlistToggles += r.wishlistToggles;
    existing.purchases += r.purchaseCount;
    existing.purchaseQuantity += r.purchaseQuantity;
    existing.revenue += r.purchaseRevenue;
    existing.uniqueSessions += r.uniqueSessions;
    map.set(pid, existing);
  }

  // Enrich with bounded raw product_view metadata (inStock, hasIntroduction, pricingStrategy, category, unitPrice)
  const introBuckets = {
    withViews: 0,
    withoutViews: 0,
    withProductIds: new Set<string>(),
    withoutProductIds: new Set<string>(),
  };

  for (const dto of opts.rawProductViews ?? []) {
    const ev = mapApiActivityToEvent(dto);
    const pid = ev.productId !== undefined ? String(ev.productId) : undefined;
    if (!pid) continue;
    const row = map.get(pid);
    if (ev.hasIntroduction === true) {
      introBuckets.withViews += 1;
      introBuckets.withProductIds.add(pid);
    } else if (ev.hasIntroduction === false) {
      introBuckets.withoutViews += 1;
      introBuckets.withoutProductIds.add(pid);
    }
    if (row) {
      if (ev.categoryName && !row.categoryName) row.categoryName = ev.categoryName;
      if (ev.inStock !== undefined) row.inStock = ev.inStock;
      if (ev.hasIntroduction !== undefined) row.hasIntroduction = ev.hasIntroduction;
      if (ev.pricingStrategy) row.pricingStrategy = ev.pricingStrategy;
      if (ev.amount && !row.unitPrice) row.unitPrice = ev.amount;
    }
  }

  // Enrich OOS variant demand from product_variant_select (inStock: false)
  for (const dto of opts.rawVariantSelects ?? []) {
    const ev = mapApiActivityToEvent(dto);
    const pid = ev.productId !== undefined ? String(ev.productId) : undefined;
    if (!pid) continue;
    const row = map.get(pid);
    if (row && ev.inStock === false) {
      row.oosVariantSelects += 1;
    }
  }

  let items = Array.from(map.values()).map((row) => {
    const ctrPct = pct(row.clicks, row.impressions);
    const addToCartRatePct = pct(row.addToCarts, row.views);
    const purchaseRatePct = pct(row.purchases, row.views);
    const estUnit = row.unitPrice ?? (row.purchases > 0 ? row.revenue / row.purchases : 0);
    const lostRevenueEstimate =
      !row.inStock || row.oosVariantSelects > 0
        ? Math.round((row.oosVariantSelects + (!row.inStock ? row.views * 0.05 : 0)) * estUnit)
        : 0;

    return {
      ...row,
      ctrPct,
      addToCartRatePct,
      purchaseRatePct,
      lostRevenueEstimate,
    };
  });

  // Compute hasIntroduction comparison across aggregated products that have known flag
  let withViews = 0;
  let withCarts = 0;
  let withPurchases = 0;
  let withoutViews = 0;
  let withoutCarts = 0;
  let withoutPurchases = 0;

  for (const row of items) {
    const pid = String(row.productId);
    if (introBuckets.withProductIds.has(pid)) {
      withViews += row.views;
      withCarts += row.addToCarts;
      withPurchases += row.purchases;
    } else if (introBuckets.withoutProductIds.has(pid)) {
      withoutViews += row.views;
      withoutCarts += row.addToCarts;
      withoutPurchases += row.purchases;
    }
  }

  // Apply search filter
  const q = opts.search?.trim().toLowerCase();
  if (q) {
    items = items.filter(
      (r) =>
        r.productName.toLowerCase().includes(q) ||
        String(r.productId).toLowerCase().includes(q) ||
        (r.categoryName ?? '').toLowerCase().includes(q),
    );
  }

  // Apply specialist focus mode
  const mode = opts.mode ?? 'all';
  if (mode !== 'all') {
    items = items.filter((r) => diagnoseMerchandisingRow(r) === mode);
  }

  // Sort by highest business impact for the selected mode
  items.sort((a, b) => {
    if (mode === 'restock_priority') {
      return b.lostRevenueEstimate - a.lostRevenueEstimate || b.oosVariantSelects - a.oosVariantSelects || b.views - a.views;
    }
    if (mode === 'low_ctr') {
      return b.impressions - a.impressions || a.ctrPct - b.ctrPct;
    }
    if (mode === 'weak_pdp') {
      return b.views - a.views || a.addToCartRatePct - b.addToCartRatePct;
    }
    return b.revenue - a.revenue || b.addToCarts - a.addToCarts || b.views - a.views || b.impressions - a.impressions;
  });

  const totalCount = items.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;

  return {
    items: items.slice(start, start + pageSize),
    totalCount,
    pageIndex: safePage,
    pageSize,
    totalPages,
    introComparison: {
      withIntroViews: withViews || introBuckets.withViews,
      withIntroAddToCartPct: pct(withCarts, withViews),
      withIntroPurchasePct: pct(withPurchases, withViews),
      withoutIntroViews: withoutViews || introBuckets.withoutViews,
      withoutIntroAddToCartPct: pct(withoutCarts, withoutViews),
      withoutIntroPurchasePct: pct(withoutPurchases, withoutViews),
    },
  };
}

// ---------------------------------------------------------------------------
// 3. Catalog & Filter Gap Report (DailySearchMetrics + raw filter_applied)
// ---------------------------------------------------------------------------

export function aggregateCatalogGaps(
  topSearches: ApiDailySearchMetricDto[],
  zeroResultSearches: ApiDailySearchMetricDto[],
  rawFilterEvents: ApiUserActivityDto[] = [],
  opts: { page?: number; pageSize?: number } = {},
): CatalogGapExtraction {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.max(1, opts.pageSize ?? 20);

  // Merge topSearches across dates for accurate total search baseline
  const allSearchMap = new Map<string, { searchCount: number; zeroResultCount: number; clickThroughCount: number; uniqueSessions: number; lastSeenAt?: string }>();
  for (const row of [...topSearches, ...zeroResultSearches]) {
    const key = row.searchTerm.trim().toLowerCase();
    if (!key) continue;
    // Deduplicate identical (date, term) rows when topSearches and zeroResultSearches overlap
    const existing = allSearchMap.get(`${row.metricDateUtc}|${key}`);
    if (!existing) {
      allSearchMap.set(`${row.metricDateUtc}|${key}`, {
        searchCount: row.searchCount,
        zeroResultCount: row.zeroResultCount,
        clickThroughCount: row.clickThroughCount,
        uniqueSessions: row.uniqueSessions,
        lastSeenAt: row.metricDateUtc,
      });
    }
  }

  const byTerm = new Map<string, ZeroResultSearchRow>();
  let totalSearches = 0;
  let zeroResultSearchCount = 0;

  for (const [compoundKey, val] of allSearchMap.entries()) {
    const term = compoundKey.split('|').slice(1).join('|');
    totalSearches += val.searchCount;
    zeroResultSearchCount += val.zeroResultCount;

    if (val.zeroResultCount > 0) {
      const prev = byTerm.get(term);
      if (prev) {
        prev.searchCount += val.searchCount;
        prev.zeroResultCount += val.zeroResultCount;
        prev.clickThroughCount += val.clickThroughCount;
        prev.uniqueSessions += val.uniqueSessions;
        if (val.lastSeenAt && (!prev.lastSeenAt || val.lastSeenAt > prev.lastSeenAt)) {
          prev.lastSeenAt = val.lastSeenAt;
        }
      } else {
        byTerm.set(term, {
          query: term,
          searchCount: val.searchCount,
          zeroResultCount: val.zeroResultCount,
          zeroResultRatePct: 0,
          clickThroughCount: val.clickThroughCount,
          uniqueSessions: val.uniqueSessions,
          mobileSharePct: 0,
          lastSeenAt: val.lastSeenAt,
        });
      }
    }
  }

  const zeroSearchesSorted = Array.from(byTerm.values())
    .map((s) => {
      const rate = pct(s.zeroResultCount, s.searchCount);
      return {
        ...s,
        zeroResultRatePct: rate,
        suggestedAction:
          s.zeroResultCount >= 10
            ? 'اولویت تامین کالا'
            : rate >= 80
            ? 'افزودن مترادف یا محصول جدید'
            : 'بررسی عنوان و برچسب‌ها',
      };
    })
    .sort((a, b) => b.zeroResultCount - a.zeroResultCount || b.searchCount - a.searchCount);

  // Extract zero-result EAV filter combinations from bounded raw filter_applied events
  const filterMap = new Map<
    string,
    { categoryName: string; filterSignature: string; filterCount: number; sessions: Set<string>; lastSeenAt?: string }
  >();

  for (const dto of rawFilterEvents) {
    const ev = mapApiActivityToEvent(dto);
    if (!ev.isZeroResult) continue;
    const categoryName = ev.categoryName || dto.entityId || 'دسته‌بندی نامشخص';
    const sig = ev.filterAttributes || 'ترکیب فیلتر بدون نتیجه';
    const key = `${categoryName}|${sig}`;
    const existing = filterMap.get(key) ?? {
      categoryName,
      filterSignature: sig,
      filterCount: 0,
      sessions: new Set<string>(),
      lastSeenAt: dto.occurredAtUtc,
    };
    existing.filterCount += 1;
    if (dto.sessionId) existing.sessions.add(dto.sessionId);
    if (dto.occurredAtUtc && (!existing.lastSeenAt || dto.occurredAtUtc > existing.lastSeenAt)) {
      existing.lastSeenAt = dto.occurredAtUtc;
    }
    filterMap.set(key, existing);
  }

  const filtersSorted: ZeroResultFilterRow[] = Array.from(filterMap.values())
    .map((f) => ({
      categoryName: f.categoryName,
      filterSignature: f.filterSignature,
      filterCount: f.filterCount,
      uniqueSessions: f.sessions.size || f.filterCount,
      lastSeenAt: f.lastSeenAt,
    }))
    .sort((a, b) => b.filterCount - a.filterCount);

  const start = (page - 1) * pageSize;

  return {
    totalSearches,
    zeroResultSearchCount,
    zeroResultSearchRatePct: pct(zeroResultSearchCount, totalSearches),
    searches: zeroSearchesSorted.slice(start, start + pageSize),
    searchesTotalCount: zeroSearchesSorted.length,
    filters: filtersSorted.slice(start, start + pageSize),
    filtersTotalCount: filtersSorted.length,
    pageIndex: page,
    pageSize,
  };
}

// ---------------------------------------------------------------------------
// 4. Banner & Campaign ROAS (DailyBannerMetrics + DailyCampaignMetrics)
// ---------------------------------------------------------------------------

export function aggregateBannerCampaignRoas(
  bannerRows: ApiDailyBannerMetricDto[],
  campaignRows: ApiDailyCampaignMetricDto[],
  deviceFilter: BehaviorDeviceFilter = 'all',
  opts: { page?: number; pageSize?: number } = {},
): BannerCampaignRoasExtraction {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.max(1, opts.pageSize ?? 20);

  const bannerMap = new Map<string, BannerSlotRoasRow>();
  for (const r of bannerRows) {
    if (!matchesDeviceFilter(r.deviceType, deviceFilter)) continue;
    const rawDev = normalizeDevice(r.deviceType);
    const dev: 'mobile' | 'desktop' | 'tablet' | 'all' =
      rawDev === 'mobile' || rawDev === 'desktop' || rawDev === 'tablet' ? rawDev : 'all';
    const slot = r.placement || 'unknown';
    const key = `${r.bannerId}|${slot}|${dev}`;
    const existing = bannerMap.get(key) ?? {
      bannerId: r.bannerId,
      bannerName: `بنر #${r.bannerId}`,
      slot,
      deviceType: dev,
      impressions: 0,
      clicks: 0,
      uniqueSessions: 0,
      ctrPct: 0,
      attributedOrders: 0,
      attributedRevenue: 0,
      hasOrderAttribution: false,
    };
    existing.impressions += r.impressions;
    existing.clicks += r.clicks;
    existing.uniqueSessions += r.uniqueSessions;
    bannerMap.set(key, existing);
  }

  const bannersSorted = Array.from(bannerMap.values())
    .map((b) => ({ ...b, ctrPct: pct(b.clicks, b.impressions) }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);

  const campaignMap = new Map<string, CampaignAttributionRow>();
  for (const c of campaignRows) {
    if (!matchesDeviceFilter(c.deviceType, deviceFilter)) continue;
    const source = c.utmSource || '(direct)';
    const medium = c.utmMedium || '(none)';
    const campaign = c.utmCampaign || '(none)';
    const key = `${source}|${medium}|${campaign}`;
    const existing = campaignMap.get(key) ?? {
      utmSource: source,
      utmMedium: medium,
      utmCampaign: campaign,
      sessions: 0,
      pageViews: 0,
      addToCarts: 0,
      checkoutSteps: 0,
      purchases: 0,
      conversionPct: 0,
      revenue: 0,
      aov: 0,
    };
    existing.sessions += c.sessions;
    existing.pageViews += c.pageViews;
    existing.addToCarts += c.addToCartCount;
    existing.checkoutSteps += c.checkoutSteps;
    existing.purchases += c.purchaseCount;
    existing.revenue += c.purchaseRevenue;
    campaignMap.set(key, existing);
  }

  const campaignsSorted = Array.from(campaignMap.values())
    .map((c) => ({
      ...c,
      conversionPct: pct(c.purchases, c.sessions),
      aov: c.purchases > 0 ? Math.round(c.revenue / c.purchases) : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue || b.sessions - a.sessions);

  const start = (page - 1) * pageSize;

  return {
    banners: bannersSorted.slice(start, start + pageSize),
    bannersTotalCount: bannersSorted.length,
    campaigns: campaignsSorted.slice(start, start + pageSize),
    campaignsTotalCount: campaignsSorted.length,
    pageIndex: page,
    pageSize,
  };
}

// ---------------------------------------------------------------------------
// 5. Pricing Strategy & Promo Effectiveness (bounded raw events preview)
// ---------------------------------------------------------------------------

export function aggregatePricingPromoFromEvents(
  rawViews: ApiUserActivityDto[],
  rawAddToCarts: ApiUserActivityDto[],
  rawPromoAttempts: ApiUserActivityDto[],
  opts: { page?: number; pageSize?: number } = {},
): PricingPromoExtraction {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.max(1, opts.pageSize ?? 20);

  const strategyMap = new Map<string, PricingStrategySegmentRow>();
  const ensureStrategy = (name: string) => {
    const key = name.trim().toLowerCase();
    let row = strategyMap.get(key);
    if (!row) {
      row = {
        pricingStrategy: key,
        views: 0,
        addToCarts: 0,
        addToCartRatePct: 0,
        purchases: 0,
        conversionPct: 0,
        revenue: 0,
      };
      strategyMap.set(key, row);
    }
    return row;
  };

  for (const dto of rawViews) {
    const ev = mapApiActivityToEvent(dto);
    if (!ev.pricingStrategy) continue;
    ensureStrategy(ev.pricingStrategy).views += 1;
  }

  for (const dto of rawAddToCarts) {
    const ev = mapApiActivityToEvent(dto);
    if (!ev.pricingStrategy) continue;
    const row = ensureStrategy(ev.pricingStrategy);
    row.addToCarts += 1;
    row.revenue += (ev.amount ?? 0) * (ev.quantity ?? 1);
  }

  const strategies = Array.from(strategyMap.values())
    .map((s) => ({
      ...s,
      addToCartRatePct: pct(s.addToCarts, Math.max(s.views, s.addToCarts)),
      conversionPct: pct(s.purchases, Math.max(s.views, s.addToCarts)),
    }))
    .sort((a, b) => b.addToCarts - a.addToCarts || b.views - a.views);

  const promoMap = new Map<string, PromoEffectivenessRow>();
  let totalAttempts = 0;
  let totalSuccess = 0;

  for (const dto of rawPromoAttempts) {
    const ev = mapApiActivityToEvent(dto);
    const code = ev.promoCode || 'کد ثبت‌شده';
    const success = ev.promoSuccess !== false;
    totalAttempts += 1;
    if (success) totalSuccess += 1;

    const existing = promoMap.get(code) ?? {
      code,
      attempts: 0,
      successCount: 0,
      failCount: 0,
      successRatePct: 0,
      topFailReason: undefined,
      attributedRevenue: 0,
    };
    existing.attempts += 1;
    if (success) {
      existing.successCount += 1;
      existing.attributedRevenue += ev.amount ?? 0;
    } else {
      existing.failCount += 1;
      if (!existing.topFailReason && ev.frictionReason) {
        existing.topFailReason = ev.frictionReason;
      }
    }
    promoMap.set(code, existing);
  }

  const promosSorted = Array.from(promoMap.values())
    .map((p) => ({ ...p, successRatePct: pct(p.successCount, p.attempts) }))
    .sort((a, b) => b.attempts - a.attempts);

  const start = (page - 1) * pageSize;

  return {
    strategies,
    promos: promosSorted.slice(start, start + pageSize),
    promosTotalCount: promosSorted.length,
    overallPromoSuccessPct: pct(totalSuccess, totalAttempts),
    pageIndex: page,
    pageSize,
  };
}

// ---------------------------------------------------------------------------
// 6. Core Web Vitals (DailyWebVitals pivot + raw web_vitals fallback)
// ---------------------------------------------------------------------------

export function aggregateWebVitals(
  dailyVitals: ApiDailyWebVitalDto[],
  funnelRows: ApiDailyFunnelMetricDto[],
  deviceFilter: BehaviorDeviceFilter = 'all',
  rawWebVitalsFallback: ApiUserActivityDto[] = [],
): WebVitalsExtraction {
  // Compute device-level conversion rate from funnel rollups for speed-vs-conversion correlation
  const devConv = new Map<string, { sessions: number; purchases: number }>();
  for (const f of funnelRows) {
    const dev = normalizeDevice(f.deviceType);
    const cur = devConv.get(dev) ?? { sessions: 0, purchases: 0 };
    cur.sessions += f.sessions;
    cur.purchases += f.purchaseSessions;
    devConv.set(dev, cur);
  }
  const convForDevice = (dev: string) => {
    const c = devConv.get(dev);
    return c ? pct(c.purchases, c.sessions) : 0;
  };

  // Path A: Pivot DailyWebVitalDto rows (sample-weighted p75 across dates)
  const filteredDaily = dailyVitals.filter((v) => matchesDeviceFilter(v.deviceType, deviceFilter));

  if (filteredDaily.length > 0) {
    interface PivotedBucket {
      routeGroup: string;
      deviceType: string;
      metrics: Map<string, { weightedP75: number; samples: number; good: number }>;
    }
    const buckets = new Map<string, PivotedBucket>();

    for (const row of filteredDaily) {
      const dev = normalizeDevice(row.deviceType);
      const rg = row.routeGroup || 'other';
      const metric = (row.metricName || '').toUpperCase();
      const key = `${rg}|${dev}`;
      const bucket = buckets.get(key) ?? {
        routeGroup: rg,
        deviceType: dev,
        metrics: new Map(),
      };
      const cur = bucket.metrics.get(metric) ?? { weightedP75: 0, samples: 0, good: 0 };
      const weight = Math.max(1, row.sampleCount);
      cur.weightedP75 += row.p75Value * weight;
      cur.samples += row.sampleCount;
      cur.good += row.goodCount;
      bucket.metrics.set(metric, cur);
      buckets.set(key, bucket);
    }

    const rows: WebVitalsRow[] = Array.from(buckets.values())
      .map((b) => {
        const val = (m: string) => {
          const entry = b.metrics.get(m);
          return entry && entry.samples > 0 ? entry.weightedP75 / entry.samples : 0;
        };
        const samples = Math.max(0, ...Array.from(b.metrics.values()).map((x) => x.samples));
        const lcpEntry = b.metrics.get('LCP');
        return {
          routeGroup: b.routeGroup,
          deviceType: b.deviceType,
          samples,
          p75LcpMs: Math.round(val('LCP')),
          p75TtfbMs: Math.round(val('TTFB')),
          p75Cls: Math.round(val('CLS') * 1000) / 1000,
          p75InpMs: b.metrics.has('INP') ? Math.round(val('INP')) : undefined,
          p75FcpMs: b.metrics.has('FCP') ? Math.round(val('FCP')) : undefined,
          goodRatePct: lcpEntry ? pct(lcpEntry.good, lcpEntry.samples) : undefined,
          conversionPct: convForDevice(b.deviceType),
        };
      })
      .sort((a, b) => b.samples - a.samples);

    return summarizeWebVitalsExtraction(rows);
  }

  // Path B: Fallback to raw bazaar-azad `web_vitals` events (handles bundled { lcpMs, ttfbMs, cls } metadata)
  const rawBuckets = new Map<
    string,
    { routeGroup: string; deviceType: string; lcps: number[]; ttfbs: number[]; clss: number[]; count: number }
  >();

  for (const dto of rawWebVitalsFallback) {
    if (!matchesDeviceFilter(dto.deviceType, deviceFilter)) continue;
    const ev = mapApiActivityToEvent(dto);
    const dev = normalizeDevice(dto.deviceType);
    const rg = ev.routeGroup || 'home';
    const key = `${rg}|${dev}`;
    const b = rawBuckets.get(key) ?? {
      routeGroup: rg,
      deviceType: dev,
      lcps: [],
      ttfbs: [],
      clss: [],
      count: 0,
    };
    b.count += 1;
    if (typeof ev.lcpMs === 'number' && ev.lcpMs > 0) b.lcps.push(ev.lcpMs);
    if (typeof ev.ttfbMs === 'number' && ev.ttfbMs > 0) b.ttfbs.push(ev.ttfbMs);
    if (typeof ev.cls === 'number' && ev.cls >= 0) b.clss.push(ev.cls);
    rawBuckets.set(key, b);
  }

  const rows: WebVitalsRow[] = Array.from(rawBuckets.values())
    .map((b) => ({
      routeGroup: b.routeGroup,
      deviceType: b.deviceType,
      samples: b.count,
      p75LcpMs: Math.round(percentile(b.lcps, 0.75)),
      p75TtfbMs: Math.round(percentile(b.ttfbs, 0.75)),
      p75Cls: Math.round(percentile(b.clss, 0.75) * 1000) / 1000,
      conversionPct: convForDevice(b.deviceType),
    }))
    .sort((a, b) => b.samples - a.samples);

  return summarizeWebVitalsExtraction(rows);
}

function summarizeWebVitalsExtraction(rows: WebVitalsRow[]): WebVitalsExtraction {
  const weightedAvg = (list: WebVitalsRow[], pick: (r: WebVitalsRow) => number) => {
    let sum = 0;
    let totalW = 0;
    for (const r of list) {
      const v = pick(r);
      if (v > 0) {
        const w = Math.max(1, r.samples);
        sum += v * w;
        totalW += w;
      }
    }
    return totalW > 0 ? sum / totalW : 0;
  };

  const mobileRows = rows.filter((r) => r.deviceType === 'mobile');
  const desktopRows = rows.filter((r) => r.deviceType === 'desktop');

  return {
    rows,
    mobileP75LcpMs: Math.round(weightedAvg(mobileRows, (r) => r.p75LcpMs)),
    desktopP75LcpMs: Math.round(weightedAvg(desktopRows, (r) => r.p75LcpMs)),
    mobileP75TtfbMs: Math.round(weightedAvg(mobileRows, (r) => r.p75TtfbMs)),
    mobileP75Cls: Math.round(weightedAvg(mobileRows, (r) => r.p75Cls) * 1000) / 1000,
  };
}

// ---------------------------------------------------------------------------
// Per-User Activity Summarizer (works immediately on GET /api/Activity)
// ---------------------------------------------------------------------------

export function summarizeUserEvents(
  userId: string,
  events: ApiUserActivityDto[],
  profile?: { fullName?: string; username?: string; phoneNumber?: string; isAnonymous?: boolean; anonymousId?: string },
): UserBehaviorSummary {
  const sessions = new Set<string>();
  const deviceCounts = new Map<string, number>();
  let productImpressions = 0;
  let productViews = 0;
  let addToCartCount = 0;
  let checkoutStartCount = 0;
  let purchaseCount = 0;
  let totalRevenue = 0;
  let zeroResultSearches = 0;
  let checkoutFrictionCount = 0;
  let promoAttempts = 0;
  let lastUtmSource: string | undefined;
  let lastUtmCampaign: string | undefined;
  let lastActiveAt: string | undefined;
  let firstSeenAt: string | undefined;
  let lastIpAddress: string | undefined;
  let lastIpMasked: string | undefined;
  let userAgentFamily: string | undefined;
  let viewport: string | undefined;
  let firstReferrer: string | undefined;
  let firstLandingPath: string | undefined;
  let lastPath: string | undefined;
  let isStitchedFromAnonymous = false;
  const lcps: number[] = [];

  // Process newest-first for "last*" fields and oldest-first for "first*" fields regardless of backend ordering.
  const mappedEvents = events.map(mapApiActivityToEvent);
  const byNewest = [...mappedEvents].sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  const byOldest = [...byNewest].reverse();

  for (const ev of byOldest) {
    if (!firstSeenAt && (ev.firstSeenAt || ev.timestamp)) {
      firstSeenAt = ev.firstSeenAt || ev.timestamp;
    } else if (ev.firstSeenAt && (!firstSeenAt || ev.firstSeenAt < firstSeenAt)) {
      firstSeenAt = ev.firstSeenAt;
    }
    if (!firstReferrer && (ev.firstReferrer || ev.referrer)) {
      firstReferrer = ev.firstReferrer || ev.referrer;
    }
    if (!firstLandingPath && (ev.firstLandingPath || ev.path)) {
      firstLandingPath = ev.firstLandingPath || ev.path;
    }
  }

  for (const ev of byNewest) {
    if (ev.sessionId) sessions.add(ev.sessionId);
    const dev = normalizeDevice(ev.deviceType);
    if (dev !== 'unknown') {
      deviceCounts.set(dev, (deviceCounts.get(dev) ?? 0) + 1);
    }
    if (!lastActiveAt && ev.timestamp) lastActiveAt = ev.timestamp;
    if (!lastIpAddress && ev.ipAddress) lastIpAddress = ev.ipAddress;
    if (!lastIpMasked && ev.ipMasked) lastIpMasked = ev.ipMasked;
    if (!userAgentFamily && ev.userAgentFamily) userAgentFamily = ev.userAgentFamily;
    if (!viewport && ev.viewport) viewport = ev.viewport;
    if (!lastPath && (ev.lastPath || ev.path)) lastPath = ev.lastPath || ev.path;
    if (!lastUtmSource && ev.utmSource) lastUtmSource = ev.utmSource;
    if (!lastUtmCampaign && ev.utmCampaign) lastUtmCampaign = ev.utmCampaign;
    if (!profile?.isAnonymous && (ev.isStitchedFromAnonymous === true || (!ev.userId && Boolean(ev.anonymousId)))) {
      isStitchedFromAnonymous = true;
    }

    switch (ev.eventType) {
      case 'product_impression':
        productImpressions += 1;
        break;
      case 'product_view':
        productViews += 1;
        break;
      case 'add_to_cart':
        addToCartCount += 1;
        break;
      case 'checkout_step':
        checkoutStartCount += 1;
        break;
      case 'checkout_friction':
        checkoutFrictionCount += 1;
        break;
      case 'purchase':
        purchaseCount += 1;
        totalRevenue += ev.amount ?? 0;
        break;
      case 'search_performed':
      case 'search':
        if (ev.isZeroResult) zeroResultSearches += 1;
        break;
      case 'promo_code_attempt':
        promoAttempts += 1;
        break;
      case 'web_vitals':
      case 'web_vital':
        if (typeof ev.lcpMs === 'number' && ev.lcpMs > 0) lcps.push(ev.lcpMs);
        break;
      default:
        break;
    }
  }

  let primaryDevice: 'mobile' | 'desktop' | 'tablet' | 'unknown' = 'unknown';
  let topDevCount = 0;
  for (const [dev, count] of deviceCounts.entries()) {
    if (count > topDevCount) {
      topDevCount = count;
      primaryDevice = dev as 'mobile' | 'desktop' | 'tablet';
    }
  }

  const sessionCount = sessions.size || (events.length > 0 ? 1 : 0);

  return {
    userId,
    anonymousId: profile?.anonymousId,
    isAnonymous: profile?.isAnonymous,
    fullName: profile?.fullName,
    username: profile?.username,
    phoneNumber: profile?.phoneNumber,
    sessionCount,
    totalEvents: events.length,
    productImpressions,
    productViews,
    addToCartCount,
    checkoutStartCount,
    purchaseCount,
    totalRevenue,
    zeroResultSearches,
    checkoutFrictionCount,
    promoAttempts,
    conversionRatePct: pct(purchaseCount, sessionCount),
    primaryDevice,
    lastIpAddress,
    lastIpMasked,
    userAgentFamily,
    viewport,
    firstReferrer,
    firstLandingPath,
    lastPath,
    firstSeenAt,
    isStitchedFromAnonymous: isStitchedFromAnonymous || undefined,
    lastUtmSource,
    lastUtmCampaign,
    lastActiveAt,
    avgLcpMs: lcps.length > 0 ? Math.round(lcps.reduce((a, b) => a + b, 0) / lcps.length) : undefined,
  };
}

export function aggregateUsersFromRawActivities(
  events: ApiUserActivityDto[],
  knownUsers: Map<string, { fullName?: string; username?: string; phoneNumber?: string }> = new Map(),
  opts: { segment?: UserBehaviorSegmentFilter; search?: string; page?: number; pageSize?: number } = {},
): { items: UserBehaviorSummary[]; totalCount: number; pageIndex: number; pageSize: number; totalPages: number } {
  const grouped = new Map<string, { isAnonymous: boolean; anonymousId?: string; events: ApiUserActivityDto[] }>();

  for (const dto of events) {
    const uid = dto.userId?.trim();
    const aid = dto.anonymousId?.trim();
    const key = uid ? `u:${uid}` : aid ? `a:${aid}` : dto.sessionId ? `s:${dto.sessionId}` : '';
    if (!key) continue;
    const entry = grouped.get(key) ?? {
      isAnonymous: !uid,
      anonymousId: aid,
      events: [],
    };
    entry.events.push(dto);
    grouped.set(key, entry);
  }

  let summaries: UserBehaviorSummary[] = Array.from(grouped.entries()).map(([key, bucket]) => {
    const rawId = key.slice(2);
    const known = !bucket.isAnonymous ? knownUsers.get(rawId) : undefined;
    return summarizeUserEvents(rawId, bucket.events, {
      ...known,
      isAnonymous: bucket.isAnonymous,
      anonymousId: bucket.anonymousId,
      fullName: known?.fullName || (bucket.isAnonymous ? `کاربر مهمان (${rawId.slice(0, 10)})` : undefined),
    });
  });

  const q = opts.search?.trim().toLowerCase();
  if (q) {
    summaries = summaries.filter(
      (u) =>
        u.userId.toLowerCase().includes(q) ||
        (u.anonymousId ?? '').toLowerCase().includes(q) ||
        (u.fullName ?? '').toLowerCase().includes(q) ||
        (u.username ?? '').toLowerCase().includes(q) ||
        (u.phoneNumber ?? '').toLowerCase().includes(q) ||
        (u.lastIpAddress ?? '').toLowerCase().includes(q) ||
        (u.lastIpMasked ?? '').toLowerCase().includes(q) ||
        (u.userAgentFamily ?? '').toLowerCase().includes(q) ||
        (u.lastUtmSource ?? '').toLowerCase().includes(q) ||
        (u.firstReferrer ?? '').toLowerCase().includes(q) ||
        (u.firstLandingPath ?? '').toLowerCase().includes(q),
    );
  }

  const seg = opts.segment ?? 'all';
  if (seg === 'anonymous_high_intent') {
    summaries = summaries.filter(isAnonymousHighIntent);
  } else if (seg === 'anonymous_only') {
    summaries = summaries.filter((u) => Boolean(u.isAnonymous));
  } else if (seg === 'registered_only') {
    summaries = summaries.filter((u) => !u.isAnonymous);
  } else if (seg === 'high_intent') {
    summaries = summaries.filter((u) => u.purchaseCount > 0 || u.checkoutStartCount > 0);
  } else if (seg === 'cart_abandoner') {
    summaries = summaries.filter((u) => u.addToCartCount > 0 && u.purchaseCount === 0);
  } else if (seg === 'friction_hit') {
    summaries = summaries.filter((u) => u.checkoutFrictionCount > 0);
  } else if (seg === 'zero_search') {
    summaries = summaries.filter((u) => u.zeroResultSearches > 0);
  }

  // Identified users first (or intent-ranked for anonymous_high_intent), then recency & engagement
  summaries.sort((a, b) => {
    if (seg === 'anonymous_high_intent') {
      return (
        b.checkoutStartCount - a.checkoutStartCount ||
        b.addToCartCount - a.addToCartCount ||
        b.productViews - a.productViews ||
        (b.lastActiveAt ?? '').localeCompare(a.lastActiveAt ?? '')
      );
    }
    if (Boolean(a.isAnonymous) !== Boolean(b.isAnonymous)) {
      return a.isAnonymous ? 1 : -1;
    }
    return (b.lastActiveAt ?? '').localeCompare(a.lastActiveAt ?? '') || b.totalEvents - a.totalEvents;
  });

  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.max(1, opts.pageSize ?? 20);
  const totalCount = summaries.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;

  return {
    items: summaries.slice(start, start + pageSize),
    totalCount,
    pageIndex: safePage,
    pageSize,
    totalPages,
  };
}
