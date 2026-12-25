export type BehaviorRange = '7d' | '30d' | '90d';
export type BehaviorDeviceFilter = 'all' | 'mobile' | 'desktop';
export type BehaviorDataSource = 'rollup' | 'hybrid' | 'raw_sample';

/**
 * Complete event catalog emitted by bazaar-azad/src/lib/activity/types.ts
 * and accepted by RetailEcommerce ActivityEventNormalizer.
 */
export type StorefrontEventType =
  | 'session_start'
  | 'page_view'
  | 'page_leave'
  | 'banner_impression'
  | 'banner_click'
  | 'search_performed'
  | 'filter_applied'
  | 'product_impression'
  | 'product_click'
  | 'product_quick_view'
  | 'product_view'
  | 'product_variant_select'
  | 'product_tab_view'
  | 'product_engagement'
  | 'wishlist_toggle'
  | 'compare_toggle'
  | 'product_share'
  | 'add_to_cart'
  | 'update_cart_qty'
  | 'remove_from_cart'
  | 'cart_view'
  | 'checkout_step'
  | 'checkout_friction'
  | 'promo_code_attempt'
  | 'purchase'
  | 'web_vitals'
  | 'user_identify';

// ---------------------------------------------------------------------------
// Raw RetailEcommerce Backend DTOs (/api/Activity/*)
// Mirrors RetailEcommerce/src/Core/Application/DTOs/User/UserActivityDtos.cs
// ---------------------------------------------------------------------------

export interface ApiDailyFunnelMetricDto {
  metricDateUtc: string;
  deviceType: string;
  utmSource: string;
  sessions: number;
  pageViews: number;
  productViews: number;
  addToCartSessions: number;
  addToCartEvents: number;
  checkoutStepSessions: number;
  checkoutSteps: number;
  purchaseSessions: number;
  purchaseCount: number;
  purchaseRevenue: number;
  cartRatePercent?: number;
  checkoutRatePercent?: number;
  purchaseConversionRatePercent?: number;
}

export interface ApiDailyProductMetricDto {
  metricDateUtc: string;
  productId: string;
  impressions: number;
  clicks: number;
  quickViews: number;
  views: number;
  addToCartCount: number;
  removeFromCartCount: number;
  wishlistToggles: number;
  purchaseCount: number;
  purchaseQuantity: number;
  purchaseRevenue: number;
  uniqueSessions: number;
  ctrPercent?: number;
  viewToCartRatePercent?: number;
}

export interface ApiDailySearchMetricDto {
  metricDateUtc: string;
  searchTerm: string;
  searchCount: number;
  zeroResultCount: number;
  clickThroughCount: number;
  uniqueSessions: number;
  zeroResultRatePercent?: number;
  ctrPercent?: number;
}

export interface ApiDailyBannerMetricDto {
  metricDateUtc: string;
  bannerId: string;
  placement: string;
  deviceType: string;
  impressions: number;
  clicks: number;
  uniqueSessions: number;
  ctrPercent?: number;
}

export interface ApiDailyWebVitalDto {
  metricDateUtc: string;
  metricName: string;
  routeGroup: string;
  deviceType: string;
  sampleCount: number;
  avgValue: number;
  p50Value: number;
  p75Value: number;
  p95Value: number;
  goodCount: number;
  needsImprovementCount: number;
  poorCount: number;
  goodRatePercent?: number;
}

export interface ApiDailyCampaignMetricDto {
  metricDateUtc: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  deviceType: string;
  sessions: number;
  pageViews: number;
  addToCartCount: number;
  checkoutSteps: number;
  purchaseCount: number;
  purchaseRevenue: number;
}

export interface ApiActivityAnalyticsDashboardDto {
  fromDateUtc: string;
  toDateUtc: string;
  generatedAtUtc: string;
  funnel: ApiDailyFunnelMetricDto[];
  topProducts: ApiDailyProductMetricDto[];
  topSearches: ApiDailySearchMetricDto[];
  zeroResultSearches: ApiDailySearchMetricDto[];
  banners: ApiDailyBannerMetricDto[];
  webVitals: ApiDailyWebVitalDto[];
  campaigns: ApiDailyCampaignMetricDto[];
}

export interface ApiUserActivityDto {
  id: number;
  eventId: string;
  eventType: string;
  userId?: string | null;
  anonymousId?: string | null;
  sessionId?: string | null;
  platform: string;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  deviceType?: string | null;
  value?: number | null;
  quantity?: number | null;
  path?: string | null;
  method?: string | null;
  statusCode?: number | null;
  utmSource?: string | null;
  utmCampaign?: string | null;
  ipAddress?: string | null;
  ipMasked?: string | null;
  userAgent?: string | null;
  userAgentFamily?: string | null;
  viewport?: string | null;
  referrer?: string | null;
  isStitchedFromAnonymous?: boolean | null;
  metadataJson?: string | null;
  occurredAtUtc: string;
  receivedAtUtc?: string;
  createdTime?: string;
}

export interface ApiPagedResultDto<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages?: number;
}

export interface ApiActivityIngestionStatsDto {
  capacity: number;
  approximateQueueDepth: number;
  fillRatio: number;
  enqueuedTotal: number;
  droppedTotal: number;
  shedLowPriorityTotal: number;
  flushedTotal: number;
}

export interface ApiActivityRollupRunResultDto {
  metricDateUtc: string;
  funnelMetricsUpserted: number;
  productMetricsUpserted: number;
  searchMetricsUpserted: number;
  bannerMetricsUpserted: number;
  webVitalsUpserted: number;
  campaignMetricsUpserted: number;
  completedAtUtc: string;
}

// ---------------------------------------------------------------------------
// Shared Query / Envelope Contracts
// ---------------------------------------------------------------------------

export interface BehaviorPagedQuery {
  range: BehaviorRange;
  deviceType?: BehaviorDeviceFilter;
  page?: number;
  pageSize?: number;
  search?: string;
}

export interface BehaviorPagedEnvelope<T> {
  items: T[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  totalPages: number;
  endpointAvailable: boolean;
  dataSource?: BehaviorDataSource;
}

export interface BehaviorOverviewResult<T> {
  data: T;
  endpointAvailable: boolean;
  dataSource?: BehaviorDataSource;
}

// ---------------------------------------------------------------------------
// Per-User Behavior & Activity Timeline
// ---------------------------------------------------------------------------

export type UserBehaviorSegmentFilter =
  | 'all'
  | 'anonymous_high_intent'
  | 'anonymous_only'
  | 'registered_only'
  | 'high_intent'
  | 'cart_abandoner'
  | 'zero_search'
  | 'friction_hit';

export interface UserBehaviorSummary {
  userId: string;
  anonymousId?: string;
  isAnonymous?: boolean;
  fullName?: string;
  username?: string;
  phoneNumber?: string;
  sessionCount: number;
  totalEvents: number;
  productImpressions: number;
  productViews: number;
  addToCartCount: number;
  checkoutStartCount: number;
  purchaseCount: number;
  totalRevenue: number;
  zeroResultSearches: number;
  checkoutFrictionCount: number;
  promoAttempts: number;
  conversionRatePct: number;
  primaryDevice: 'mobile' | 'desktop' | 'tablet' | 'unknown';
  lastIpAddress?: string;
  lastIpMasked?: string;
  userAgentFamily?: string;
  viewport?: string;
  firstReferrer?: string;
  firstLandingPath?: string;
  lastPath?: string;
  firstSeenAt?: string;
  isStitchedFromAnonymous?: boolean;
  lastUtmSource?: string;
  lastUtmCampaign?: string;
  lastActiveAt?: string;
  avgLcpMs?: number;
}

export interface UserActivityEvent {
  id: string;
  eventId?: string;
  userId?: string;
  anonymousId?: string;
  sessionId?: string;
  platform?: string;
  eventType: StorefrontEventType | string;
  timestamp: string;
  deviceType?: 'mobile' | 'desktop' | 'tablet' | string;
  ipAddress?: string;
  ipMasked?: string;
  userAgentFamily?: string;
  viewport?: string;
  referrer?: string;
  firstReferrer?: string;
  firstLandingPath?: string;
  lastPath?: string;
  firstSeenAt?: string;
  isStitchedFromAnonymous?: boolean;
  path?: string;
  routeGroup?: string;
  entityType?: string;
  entityId?: string;
  productId?: string | number;
  productName?: string;
  categoryName?: string;
  brand?: string;
  variantName?: string;
  optionName?: string;
  checkoutStep?: number;
  stepLabel?: string;
  frictionField?: string;
  frictionReason?: string;
  searchQuery?: string;
  filterAttributes?: string;
  isZeroResult?: boolean;
  inStock?: boolean;
  hasIntroduction?: boolean;
  pricingStrategy?: string;
  bannerId?: string | number;
  bannerSlot?: string;
  bannerPosition?: string;
  utmSource?: string;
  utmCampaign?: string;
  promoCode?: string;
  promoSuccess?: boolean;
  amount?: number;
  quantity?: number;
  dwellMs?: number;
  scrollBucket?: number;
  lcpMs?: number;
  ttfbMs?: number;
  cls?: number;
}

// ---------------------------------------------------------------------------
// 1. Funnel & Drop-Off Waterfall + Checkout Friction
// ---------------------------------------------------------------------------

export interface FunnelStep {
  key: string;
  label: string;
  eventName: string;
  checkoutStep?: number;
  totalSessions: number;
  mobileSessions: number;
  desktopSessions: number;
  stepConversionPct: number;
  dropOffCount: number;
  dropOffPct: number;
  /** True when the step count represents events rather than distinct sessions. */
  isEventCount?: boolean;
}

export interface CheckoutFrictionRow {
  step: number;
  stepLabel: string;
  field: string;
  deviceType: 'mobile' | 'desktop' | 'all';
  errorCount: number;
  abandonCount: number;
  affectedSessions: number;
  topReason?: string;
}

export interface FunnelExtraction {
  steps: FunnelStep[];
  overallConversionPct: number;
  mobileConversionPct: number;
  desktopConversionPct: number;
  authGatePassPct: number;
  totalRevenue: number;
  totalPurchases: number;
  checkoutFriction: CheckoutFrictionRow[];
  hasGranularCheckoutSteps: boolean;
  generatedAtUtc?: string;
}

// ---------------------------------------------------------------------------
// 2. Product Merchandising Matrix
// ---------------------------------------------------------------------------

export type MerchandisingFocusMode =
  | 'all'
  | 'low_ctr'
  | 'weak_pdp'
  | 'restock_priority';

export interface ProductMerchandisingRow {
  productId: string | number;
  productName: string;
  categoryName?: string;
  coverImage?: string;
  impressions: number;
  clicks: number;
  quickViews: number;
  ctrPct: number;
  views: number;
  addToCarts: number;
  removeFromCarts: number;
  wishlistToggles: number;
  addToCartRatePct: number;
  purchases: number;
  purchaseQuantity: number;
  purchaseRatePct: number;
  revenue: number;
  uniqueSessions: number;
  inStock: boolean;
  oosVariantSelects: number;
  hasIntroduction: boolean;
  pricingStrategy?: string;
  unitPrice?: number;
  lostRevenueEstimate: number;
}

export interface IntroComparisonSummary {
  withIntroViews: number;
  withIntroAddToCartPct: number;
  withIntroPurchasePct: number;
  withoutIntroViews: number;
  withoutIntroAddToCartPct: number;
  withoutIntroPurchasePct: number;
}

export interface MerchandisingExtraction {
  items: ProductMerchandisingRow[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  totalPages: number;
  introComparison: IntroComparisonSummary;
}

// ---------------------------------------------------------------------------
// 3. Catalog & Filter Gap Report
// ---------------------------------------------------------------------------

export interface ZeroResultSearchRow {
  query: string;
  searchCount: number;
  zeroResultCount: number;
  zeroResultRatePct: number;
  clickThroughCount: number;
  uniqueSessions: number;
  mobileSharePct: number;
  lastSeenAt?: string;
  suggestedAction?: string;
}

export interface ZeroResultFilterRow {
  categoryId?: number;
  categoryName: string;
  filterSignature: string;
  filterCount: number;
  uniqueSessions: number;
  lastSeenAt?: string;
}

export interface CatalogGapExtraction {
  totalSearches: number;
  zeroResultSearchCount: number;
  zeroResultSearchRatePct: number;
  searches: ZeroResultSearchRow[];
  searchesTotalCount: number;
  filters: ZeroResultFilterRow[];
  filtersTotalCount: number;
  pageIndex: number;
  pageSize: number;
}

// ---------------------------------------------------------------------------
// 4. Banner & Campaign ROAS
// ---------------------------------------------------------------------------

export interface BannerSlotRoasRow {
  bannerId: string | number;
  bannerName: string;
  slot: string;
  position?: string;
  deviceType: 'mobile' | 'desktop' | 'tablet' | 'all';
  impressions: number;
  clicks: number;
  uniqueSessions: number;
  ctrPct: number;
  attributedOrders: number;
  attributedRevenue: number;
  /** False when DailyBannerMetrics does not yet attach downstream order attribution. */
  hasOrderAttribution?: boolean;
}

export interface CampaignAttributionRow {
  utmSource: string;
  utmMedium?: string;
  utmCampaign: string;
  sessions: number;
  pageViews: number;
  addToCarts: number;
  checkoutSteps: number;
  purchases: number;
  conversionPct: number;
  revenue: number;
  aov: number;
}

export interface BannerCampaignRoasExtraction {
  banners: BannerSlotRoasRow[];
  bannersTotalCount: number;
  campaigns: CampaignAttributionRow[];
  campaignsTotalCount: number;
  pageIndex: number;
  pageSize: number;
}

// ---------------------------------------------------------------------------
// 5. Pricing Strategy & Promo Effectiveness
// ---------------------------------------------------------------------------

export interface PricingStrategySegmentRow {
  pricingStrategy: string;
  views: number;
  addToCarts: number;
  addToCartRatePct: number;
  purchases: number;
  conversionPct: number;
  revenue: number;
  avgMarginPct?: number;
}

export interface PromoEffectivenessRow {
  code: string;
  attempts: number;
  successCount: number;
  failCount: number;
  successRatePct: number;
  topFailReason?: string;
  attributedRevenue: number;
}

export interface PricingPromoExtraction {
  strategies: PricingStrategySegmentRow[];
  promos: PromoEffectivenessRow[];
  promosTotalCount: number;
  overallPromoSuccessPct: number;
  pageIndex: number;
  pageSize: number;
}

// ---------------------------------------------------------------------------
// 6. Speed vs Conversion Monitor (Core Web Vitals)
// ---------------------------------------------------------------------------

export type WebVitalRating = 'good' | 'needs_improvement' | 'poor';

export interface WebVitalsRow {
  deviceType: 'mobile' | 'desktop' | 'tablet' | string;
  routeGroup: string;
  samples: number;
  p75LcpMs: number;
  p75TtfbMs: number;
  p75Cls: number;
  p75InpMs?: number;
  p75FcpMs?: number;
  goodRatePct?: number;
  conversionPct: number;
  bounceRatePct?: number;
}

export interface WebVitalsExtraction {
  rows: WebVitalsRow[];
  mobileP75LcpMs: number;
  desktopP75LcpMs: number;
  mobileP75TtfbMs: number;
  mobileP75Cls: number;
}

// ---------------------------------------------------------------------------
// Behavioral KPIs & Goal Setting
// ---------------------------------------------------------------------------

export type BehaviorGoalMetricKey =
  | 'funnel_conversion_pct'
  | 'auth_gate_pass_pct'
  | 'pdp_to_cart_pct'
  | 'zero_result_search_pct'
  | 'mobile_p75_lcp_ms'
  | 'promo_success_pct'
  | 'banner_ctr_pct'
  | 'user_conversion_pct';

export type GoalDirection = 'higher_better' | 'lower_better';
export type GoalTeamOwner = 'marketing' | 'seller' | 'product';

export interface BehaviorGoal {
  id: string;
  title: string;
  metricKey: BehaviorGoalMetricKey;
  targetValue: number;
  unit: string;
  direction: GoalDirection;
  range: BehaviorRange;
  teamOwner: GoalTeamOwner;
  /** Optional user ID when the goal targets a specific user/cohort. */
  userId?: string;
  notes?: string;
  createdAt: string;
}

export interface CreateBehaviorGoalRequest {
  title: string;
  metricKey: BehaviorGoalMetricKey;
  targetValue: number;
  unit: string;
  direction: GoalDirection;
  range: BehaviorRange;
  teamOwner: GoalTeamOwner;
  userId?: string;
  notes?: string;
}

export interface BehaviorSnapshotMetrics {
  funnel_conversion_pct?: number;
  auth_gate_pass_pct?: number;
  pdp_to_cart_pct?: number;
  zero_result_search_pct?: number;
  mobile_p75_lcp_ms?: number;
  promo_success_pct?: number;
  banner_ctr_pct?: number;
  user_conversion_pct?: number;
}
