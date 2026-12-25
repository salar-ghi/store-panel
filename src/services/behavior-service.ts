import apiClient from '@/lib/api-client';
import { notifyApiError } from '@/lib/notify-error';
import { DEFAULT_BEHAVIOR_GOALS } from '@/lib/behavior-analytics';
import {
  aggregateBannerCampaignRoas,
  aggregateCatalogGaps,
  aggregateFunnelFromDailyRows,
  aggregateMerchandisingFromDailyRows,
  aggregatePricingPromoFromEvents,
  aggregateUsersFromRawActivities,
  aggregateWebVitals,
  mapApiActivityToEvent,
  rangeToUtcDateWindow,
  summarizeUserEvents,
} from '@/lib/behavior-adapters';
import {
  ApiActivityAnalyticsDashboardDto,
  ApiActivityIngestionStatsDto,
  ApiActivityRollupRunResultDto,
  ApiDailyProductMetricDto,
  ApiDailySearchMetricDto,
  ApiPagedResultDto,
  ApiUserActivityDto,
  BannerCampaignRoasExtraction,
  BehaviorDeviceFilter,
  BehaviorGoal,
  BehaviorOverviewResult,
  BehaviorPagedEnvelope,
  BehaviorPagedQuery,
  BehaviorRange,
  CatalogGapExtraction,
  CreateBehaviorGoalRequest,
  FunnelExtraction,
  MerchandisingExtraction,
  MerchandisingFocusMode,
  PricingPromoExtraction,
  UserActivityEvent,
  UserBehaviorSegmentFilter,
  UserBehaviorSummary,
  WebVitalsExtraction,
} from '@/types/behavior';

const ACTIVITY_BASE = '/api/Activity';
const GOALS_STORAGE_KEY = 'store_panel_behavior_goals_v1';
export const DEFAULT_BEHAVIOR_PAGE_SIZE = 20;

function getHttpStatus(err: unknown): number | undefined {
  return (err as { response?: { status?: number } })?.response?.status;
}

function isMissingEndpoint(err: unknown): boolean {
  const status = getHttpStatus(err);
  return status === 404 || status === 405 || status === 501;
}

function isAuthDenied(err: unknown): boolean {
  const status = getHttpStatus(err);
  return status === 401 || status === 403;
}

const EMPTY_DASHBOARD: ApiActivityAnalyticsDashboardDto = {
  fromDateUtc: '',
  toDateUtc: '',
  generatedAtUtc: '',
  funnel: [],
  topProducts: [],
  topSearches: [],
  zeroResultSearches: [],
  banners: [],
  webVitals: [],
  campaigns: [],
};

const EMPTY_PAGED_ACTIVITIES: ApiPagedResultDto<ApiUserActivityDto> = {
  items: [],
  totalCount: 0,
  page: 1,
  pageSize: DEFAULT_BEHAVIOR_PAGE_SIZE,
  totalPages: 0,
};

async function safeGet<T>(
  url: string,
  fallback: T,
  params?: Record<string, unknown>,
  options?: { silentError?: boolean },
): Promise<BehaviorOverviewResult<T>> {
  try {
    const { data } = await apiClient.get<T>(url, { params });
    return {
      data: (data ?? fallback) as T,
      endpointAvailable: true,
    };
  } catch (err) {
    if (isMissingEndpoint(err)) {
      return { data: fallback, endpointAvailable: false };
    }
    if (!options?.silentError && !isAuthDenied(err)) {
      notifyApiError(err, 'خطا در دریافت داده‌های رفتار کاربران');
    }
    return { data: fallback, endpointAvailable: true };
  }
}

export function buildBehaviorQueryParams<T extends BehaviorPagedQuery>(
  query: T,
): Record<string, unknown> {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(200, Math.max(1, query.pageSize ?? DEFAULT_BEHAVIOR_PAGE_SIZE));
  const { fromDate, toDate } = rangeToUtcDateWindow(query.range ?? '7d');
  const params: Record<string, unknown> = {
    fromDate,
    toDate,
    page,
    pageSize,
  };
  if (query.deviceType && query.deviceType !== 'all') {
    params.deviceType = query.deviceType;
  }
  if (typeof query.search === 'string' && query.search.trim()) {
    params.search = query.search.trim();
  }
  Object.entries(query as Record<string, unknown>).forEach(([k, v]) => {
    if (
      k in params ||
      k === 'range' ||
      k === 'page' ||
      k === 'pageSize' ||
      k === 'deviceType' ||
      k === 'search'
    ) {
      return;
    }
    if (v !== undefined && v !== null && v !== '' && v !== 'all') {
      params[k] = v;
    }
  });
  return params;
}

function readLocalGoals(): BehaviorGoal[] {
  if (typeof localStorage === 'undefined') return DEFAULT_BEHAVIOR_GOALS;
  try {
    const raw = localStorage.getItem(GOALS_STORAGE_KEY);
    if (!raw) return DEFAULT_BEHAVIOR_GOALS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_BEHAVIOR_GOALS;
  } catch {
    return DEFAULT_BEHAVIOR_GOALS;
  }
}

function writeLocalGoals(goals: BehaviorGoal[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(GOALS_STORAGE_KEY, JSON.stringify(goals));
  } catch {
    // Ignore quota errors
  }
}

export interface RawActivityExplorerQuery {
  range: BehaviorRange;
  page?: number;
  pageSize?: number;
  platform?: string;
  userId?: string;
  anonymousId?: string;
  ipAddress?: string;
  sessionId?: string;
  eventType?: string;
  entityType?: string;
  entityId?: string;
  deviceType?: BehaviorDeviceFilter;
  utmSource?: string;
  utmCampaign?: string;
  includeStitchedAnonymous?: boolean;
}

async function fetchRawActivityPage(
  query: RawActivityExplorerQuery,
  silentError = true,
): Promise<BehaviorOverviewResult<ApiPagedResultDto<ApiUserActivityDto>>> {
  const { fromDate, toDate } = rangeToUtcDateWindow(query.range);
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(200, Math.max(1, query.pageSize ?? DEFAULT_BEHAVIOR_PAGE_SIZE));

  const params: Record<string, unknown> = {
    fromDate,
    toDate,
    page,
    pageSize,
    includeStitchedAnonymous: query.includeStitchedAnonymous ?? true,
  };

  if (query.platform) params.platform = query.platform;
  if (query.userId) params.userId = query.userId;
  if (query.anonymousId) params.anonymousId = query.anonymousId;
  if (query.ipAddress) params.ipAddress = query.ipAddress;
  if (query.sessionId) params.sessionId = query.sessionId;
  if (query.eventType && query.eventType !== 'all') params.eventType = query.eventType;
  if (query.entityType) params.entityType = query.entityType;
  if (query.entityId) params.entityId = query.entityId;
  if (query.deviceType && query.deviceType !== 'all') params.deviceType = query.deviceType;
  if (query.utmSource) params.utmSource = query.utmSource;
  if (query.utmCampaign) params.utmCampaign = query.utmCampaign;

  return safeGet<ApiPagedResultDto<ApiUserActivityDto>>(
    ACTIVITY_BASE,
    EMPTY_PAGED_ACTIVITIES,
    params,
    { silentError },
  );
}

/**
 * Fetches a lightweight map of user profiles (only 1 page of 100) to enrich
 * raw activity userIds with real names/phones without blocking or overfetching.
 */
async function fetchKnownUsersLookup(): Promise<
  Map<string, { fullName?: string; username?: string; phoneNumber?: string }>
> {
  const lookup = new Map<string, { fullName?: string; username?: string; phoneNumber?: string }>();
  try {
    const { data } = await apiClient.get<unknown>('/api/User/users', {
      params: { pageIndex: 1, pageSize: 100 },
    });
    const list = Array.isArray(data)
      ? data
      : ((data as Record<string, unknown>)?.items as unknown[]) ?? [];
    for (const raw of list) {
      const u = raw as Record<string, unknown>;
      const id = u.id !== undefined && u.id !== null ? String(u.id) : '';
      if (!id) continue;
      const first = typeof u.firstName === 'string' ? u.firstName : '';
      const last = typeof u.lastName === 'string' ? u.lastName : '';
      const fullName = `${first} ${last}`.trim() || (typeof u.username === 'string' ? u.username : undefined);
      lookup.set(id, {
        fullName,
        username: typeof u.username === 'string' ? u.username : undefined,
        phoneNumber: typeof u.phoneNumber === 'string' ? u.phoneNumber : undefined,
      });
    }
  } catch {
    // Non-critical enrichment — gracefully ignore
  }
  return lookup;
}

export const BehaviorService = {
  /**
   * Single unified CQRS read (< 20ms cached on RetailEcommerce) returning all 6 summary tables.
   */
  async getAnalyticsDashboard(
    range: BehaviorRange = '7d',
    top = 100,
  ): Promise<BehaviorOverviewResult<ApiActivityAnalyticsDashboardDto>> {
    const { fromDate, toDate } = rangeToUtcDateWindow(range);
    const res = await safeGet<ApiActivityAnalyticsDashboardDto>(
      `${ACTIVITY_BASE}/analytics/dashboard`,
      EMPTY_DASHBOARD,
      { fromDate, toDate, top: Math.min(100, Math.max(1, top)) },
    );
    return { ...res, dataSource: 'rollup' };
  },

  /**
   * Live bounded ingestion queue telemetry (Admin/Manager/Analytics/Developer).
   * Returns null silently if the current user lacks the role or endpoint is unavailable.
   */
  async getIngestionStats(): Promise<ApiActivityIngestionStatsDto | null> {
    try {
      const { data } = await apiClient.get<ApiActivityIngestionStatsDto>(
        `${ACTIVITY_BASE}/ingestion/stats`,
        { _skipAuthLogout: true },
      );
      return data ?? null;
    } catch {
      return null;
    }
  },

  /**
   * On-demand trigger to recompute today's UTC summary tables & evict backend cache.
   */
  async runDailyRollup(dateUtcIso?: string): Promise<ApiActivityRollupRunResultDto> {
    const { data } = await apiClient.post<ApiActivityRollupRunResultDto>(
      `${ACTIVITY_BASE}/rollups/run`,
      null,
      { params: dateUtcIso ? { date: dateUtcIso } : undefined },
    );
    return data;
  },

  /**
   * Server-paginated raw activity explorer backed directly by GET /api/Activity.
   */
  async getRawActivities(
    query: RawActivityExplorerQuery,
  ): Promise<BehaviorPagedEnvelope<UserActivityEvent>> {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(200, Math.max(1, query.pageSize ?? DEFAULT_BEHAVIOR_PAGE_SIZE));
    const res = await fetchRawActivityPage(query, false);
    const rawItems = Array.isArray(res.data?.items) ? res.data.items : [];
    const totalCount = typeof res.data?.totalCount === 'number' ? res.data.totalCount : rawItems.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

    return {
      items: rawItems.map(mapApiActivityToEvent),
      totalCount,
      pageIndex: res.data?.page || page,
      pageSize: res.data?.pageSize || pageSize,
      totalPages,
      endpointAvailable: res.endpointAvailable,
      dataSource: 'raw_sample',
    };
  },

  /**
   * Per-user behavior summary table for Users -> رفتار و فعالیت.
   * Uses bounded GET /api/Activity?platform=bazaar-azad&pageSize=200 until a dedicated
   * /api/Activity/analytics/users rollup is added to RetailEcommerce.
   */
  async getUsersSummary(
    query: BehaviorPagedQuery & { segment?: UserBehaviorSegmentFilter; sortBy?: string },
  ): Promise<BehaviorPagedEnvelope<UserBehaviorSummary>> {
    const [eventsRes, knownUsers] = await Promise.all([
      fetchRawActivityPage(
        {
          range: query.range,
          deviceType: query.deviceType,
          platform: 'bazaar-azad',
          page: 1,
          pageSize: 200,
        },
        false,
      ),
      fetchKnownUsersLookup(),
    ]);

    const paged = aggregateUsersFromRawActivities(eventsRes.data?.items ?? [], knownUsers, {
      segment: query.segment,
      search: query.search,
      page: query.page,
      pageSize: query.pageSize ?? DEFAULT_BEHAVIOR_PAGE_SIZE,
    });

    return {
      ...paged,
      endpointAvailable: eventsRes.endpointAvailable,
      dataSource: 'raw_sample',
    };
  },

  /**
   * Live KPI summary for an individual user with stitched anonymous history.
   */
  async getUserProfileBehavior(
    userId: string,
    range: BehaviorRange = '7d',
  ): Promise<BehaviorOverviewResult<UserBehaviorSummary | null>> {
    const res = await fetchRawActivityPage(
      {
        range,
        userId,
        includeStitchedAnonymous: true,
        page: 1,
        pageSize: 200,
      },
      true,
    );

    const items = res.data?.items ?? [];
    if (items.length === 0) {
      return {
        data: null,
        endpointAvailable: res.endpointAvailable,
        dataSource: 'raw_sample',
      };
    }

    return {
      data: summarizeUserEvents(userId, items),
      endpointAvailable: res.endpointAvailable,
      dataSource: 'raw_sample',
    };
  },

  /**
   * Server-paginated timeline for a single user (including stitched pre-login anonymous events).
   */
  async getUserActivity(
    userId: string,
    query: BehaviorPagedQuery & { eventType?: string },
  ): Promise<BehaviorPagedEnvelope<UserActivityEvent>> {
    return this.getRawActivities({
      range: query.range,
      userId,
      includeStitchedAnonymous: true,
      eventType: query.eventType,
      deviceType: query.deviceType,
      page: query.page,
      pageSize: query.pageSize ?? DEFAULT_BEHAVIOR_PAGE_SIZE,
    });
  },

  /**
   * Extraction 1: Funnel & Drop-Off Waterfall + Checkout Friction.
   * Combines pre-aggregated DailyFunnelMetrics with bounded checkout_step & checkout_friction samples.
   */
  async getFunnel(
    query: Pick<BehaviorPagedQuery, 'range' | 'deviceType'>,
    cachedDashboard?: ApiActivityAnalyticsDashboardDto,
  ): Promise<BehaviorOverviewResult<FunnelExtraction>> {
    const [dashRes, checkoutStepsRes, frictionRes] = await Promise.all([
      cachedDashboard
        ? Promise.resolve({ data: cachedDashboard, endpointAvailable: true })
        : this.getAnalyticsDashboard(query.range),
      fetchRawActivityPage(
        { range: query.range, eventType: 'checkout_step', deviceType: query.deviceType, page: 1, pageSize: 100 },
        true,
      ),
      fetchRawActivityPage(
        { range: query.range, eventType: 'checkout_friction', deviceType: query.deviceType, page: 1, pageSize: 100 },
        true,
      ),
    ]);

    const funnel = aggregateFunnelFromDailyRows(
      dashRes.data.funnel ?? [],
      query.deviceType ?? 'all',
      checkoutStepsRes.data?.items ?? [],
      frictionRes.data?.items ?? [],
    );
    funnel.generatedAtUtc = dashRes.data.generatedAtUtc || undefined;

    return {
      data: funnel,
      endpointAvailable: dashRes.endpointAvailable,
      dataSource:
        (checkoutStepsRes.data?.items?.length ?? 0) > 0 || (frictionRes.data?.items?.length ?? 0) > 0
          ? 'hybrid'
          : 'rollup',
    };
  },

  /**
   * Extraction 2: Product Merchandising Matrix.
   * Reads DailyProductMetrics (up to 200 rows) + enriches bounded product_view & product_variant_select signals.
   */
  async getMerchandising(
    query: BehaviorPagedQuery & { mode?: MerchandisingFocusMode },
  ): Promise<BehaviorOverviewResult<MerchandisingExtraction>> {
    const { fromDate, toDate } = rangeToUtcDateWindow(query.range);
    const [productsRes, viewsRes, variantRes] = await Promise.all([
      safeGet<ApiDailyProductMetricDto[]>(
        `${ACTIVITY_BASE}/analytics/products`,
        [],
        { fromDate, toDate, top: 200 },
      ),
      fetchRawActivityPage(
        { range: query.range, eventType: 'product_view', page: 1, pageSize: 100 },
        true,
      ),
      fetchRawActivityPage(
        { range: query.range, eventType: 'product_variant_select', page: 1, pageSize: 100 },
        true,
      ),
    ]);

    const data = aggregateMerchandisingFromDailyRows(productsRes.data ?? [], {
      mode: query.mode,
      search: query.search,
      page: query.page,
      pageSize: query.pageSize ?? DEFAULT_BEHAVIOR_PAGE_SIZE,
      rawProductViews: viewsRes.data?.items ?? [],
      rawVariantSelects: variantRes.data?.items ?? [],
    });

    return {
      data,
      endpointAvailable: productsRes.endpointAvailable,
      dataSource:
        (viewsRes.data?.items?.length ?? 0) > 0 || (variantRes.data?.items?.length ?? 0) > 0
          ? 'hybrid'
          : 'rollup',
    };
  },

  /**
   * Extraction 3: Catalog & Filter Gap Report.
   * Uses DailySearchMetrics (both top + zeroResultsOnly) + bounded raw filter_applied events.
   */
  async getCatalogGaps(
    query: BehaviorPagedQuery,
    cachedDashboard?: ApiActivityAnalyticsDashboardDto,
  ): Promise<BehaviorOverviewResult<CatalogGapExtraction>> {
    const { fromDate, toDate } = rangeToUtcDateWindow(query.range);
    const [topRes, zeroRes, filterRes] = await Promise.all([
      cachedDashboard
        ? Promise.resolve({ data: cachedDashboard.topSearches ?? [], endpointAvailable: true })
        : safeGet<ApiDailySearchMetricDto[]>(`${ACTIVITY_BASE}/analytics/search`, [], {
            fromDate,
            toDate,
            top: 200,
            zeroResultsOnly: false,
          }),
      cachedDashboard
        ? Promise.resolve({ data: cachedDashboard.zeroResultSearches ?? [], endpointAvailable: true })
        : safeGet<ApiDailySearchMetricDto[]>(`${ACTIVITY_BASE}/analytics/search`, [], {
            fromDate,
            toDate,
            top: 200,
            zeroResultsOnly: true,
          }),
      fetchRawActivityPage(
        { range: query.range, eventType: 'filter_applied', page: 1, pageSize: 100 },
        true,
      ),
    ]);

    const data = aggregateCatalogGaps(
      topRes.data ?? [],
      zeroRes.data ?? [],
      filterRes.data?.items ?? [],
      { page: query.page, pageSize: query.pageSize ?? DEFAULT_BEHAVIOR_PAGE_SIZE },
    );

    return {
      data,
      endpointAvailable: topRes.endpointAvailable || zeroRes.endpointAvailable,
      dataSource: (filterRes.data?.items?.length ?? 0) > 0 ? 'hybrid' : 'rollup',
    };
  },

  /**
   * Extraction 4: Banner & Campaign ROAS.
   * Reads DailyBannerMetrics + DailyCampaignMetrics directly from CQRS summary tables.
   */
  async getBannerRoas(
    query: BehaviorPagedQuery,
    cachedDashboard?: ApiActivityAnalyticsDashboardDto,
  ): Promise<BehaviorOverviewResult<BannerCampaignRoasExtraction>> {
    const dashRes = cachedDashboard
      ? { data: cachedDashboard, endpointAvailable: true }
      : await this.getAnalyticsDashboard(query.range);

    const data = aggregateBannerCampaignRoas(
      dashRes.data.banners ?? [],
      dashRes.data.campaigns ?? [],
      query.deviceType ?? 'all',
      { page: query.page, pageSize: query.pageSize ?? DEFAULT_BEHAVIOR_PAGE_SIZE },
    );

    return {
      data,
      endpointAvailable: dashRes.endpointAvailable,
      dataSource: 'rollup',
    };
  },

  /**
   * Extraction 5: Pricing Strategy & Promo Effectiveness.
   * Uses bounded raw product_view / add_to_cart / promo_code_attempt events until
   * RetailEcommerce adds DailyPricingPromoMetrics.
   */
  async getPricingPromo(
    query: BehaviorPagedQuery,
  ): Promise<BehaviorOverviewResult<PricingPromoExtraction>> {
    const [viewsRes, cartRes, promoRes] = await Promise.all([
      fetchRawActivityPage({ range: query.range, eventType: 'product_view', page: 1, pageSize: 100 }, true),
      fetchRawActivityPage({ range: query.range, eventType: 'add_to_cart', page: 1, pageSize: 100 }, true),
      fetchRawActivityPage(
        { range: query.range, eventType: 'promo_code_attempt', page: 1, pageSize: 100 },
        true,
      ),
    ]);

    const data = aggregatePricingPromoFromEvents(
      viewsRes.data?.items ?? [],
      cartRes.data?.items ?? [],
      promoRes.data?.items ?? [],
      { page: query.page, pageSize: query.pageSize ?? DEFAULT_BEHAVIOR_PAGE_SIZE },
    );

    return {
      data,
      endpointAvailable: promoRes.endpointAvailable || cartRes.endpointAvailable,
      dataSource: 'raw_sample',
    };
  },

  /**
   * Extraction 6: Speed vs Conversion Monitor (Core Web Vitals).
   * Pivots DailyWebVitals; automatically falls back to bounded raw `web_vitals` events
   * when DailyWebVitals is empty (handles bazaar-azad bundled metadata payload).
   */
  async getWebVitals(
    query: Pick<BehaviorPagedQuery, 'range' | 'deviceType'>,
    cachedDashboard?: ApiActivityAnalyticsDashboardDto,
  ): Promise<BehaviorOverviewResult<WebVitalsExtraction>> {
    const dashRes = cachedDashboard
      ? { data: cachedDashboard, endpointAvailable: true }
      : await this.getAnalyticsDashboard(query.range);

    const dailyVitals = dashRes.data.webVitals ?? [];
    let rawFallback: ApiUserActivityDto[] = [];
    let dataSource: 'rollup' | 'raw_sample' = 'rollup';

    if (dailyVitals.length === 0) {
      const rawRes = await fetchRawActivityPage(
        { range: query.range, eventType: 'web_vitals', deviceType: query.deviceType, page: 1, pageSize: 100 },
        true,
      );
      rawFallback = rawRes.data?.items ?? [];
      if (rawFallback.length > 0) dataSource = 'raw_sample';
    }

    const data = aggregateWebVitals(
      dailyVitals,
      dashRes.data.funnel ?? [],
      query.deviceType ?? 'all',
      rawFallback,
    );

    return {
      data,
      endpointAvailable: dashRes.endpointAvailable,
      dataSource,
    };
  },

  /**
   * Behavioral KPI Goals (tries optional /api/Activity/goals, falls back seamlessly to localStorage).
   */
  async getGoals(userId?: string): Promise<{ goals: BehaviorGoal[]; persistedOnServer: boolean }> {
    try {
      const { data } = await apiClient.get<BehaviorGoal[]>(`${ACTIVITY_BASE}/goals`, {
        params: userId ? { userId } : undefined,
      });
      const list = Array.isArray(data) ? data : [];
      return { goals: list, persistedOnServer: true };
    } catch (err) {
      if (isMissingEndpoint(err) || isAuthDenied(err)) {
        const local = readLocalGoals();
        const filtered = userId
          ? local.filter((g) => !g.userId || g.userId === userId)
          : local.filter((g) => !g.userId);
        return { goals: filtered, persistedOnServer: false };
      }
      return { goals: readLocalGoals(), persistedOnServer: false };
    }
  },

  async createGoal(payload: CreateBehaviorGoalRequest): Promise<BehaviorGoal> {
    try {
      const { data } = await apiClient.post<BehaviorGoal>(`${ACTIVITY_BASE}/goals`, payload);
      return data;
    } catch (err) {
      if (!isMissingEndpoint(err)) throw err;
      const created: BehaviorGoal = {
        ...payload,
        id: `goal-${Date.now()}`,
        createdAt: new Date().toISOString(),
      };
      const existing = readLocalGoals();
      writeLocalGoals([created, ...existing]);
      return created;
    }
  },

  async deleteGoal(id: string): Promise<void> {
    try {
      await apiClient.delete(`${ACTIVITY_BASE}/goals/${encodeURIComponent(id)}`);
    } catch (err) {
      if (!isMissingEndpoint(err)) throw err;
      const next = readLocalGoals().filter((g) => g.id !== id);
      writeLocalGoals(next);
    }
  },
};

export default BehaviorService;
