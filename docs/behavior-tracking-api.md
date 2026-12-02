# Behavior & Activity Tracking Integration Contract (`bazaar-azad` ↔ `RetailEcommerce` ↔ `store-panel`)

This document reflects a complete audit of:
- **Storefront**: `bazaar-azad` (`src/lib/activity/*`, `ActivityTrackerBootstrap.tsx`, `ProductCard.tsx`, `ProductDetails.tsx`, `BasketPage.tsx`, `CheckoutPage.tsx`, `useFacetedFilters.ts`, `HeroCarousel.tsx`, `BannerSection.tsx`)
- **Backend**: `RetailEcommerce` (`ActivityController.cs`, `ActivityEventNormalizer.cs`, `ActivityRollupService.cs`, `ActivityAnalyticsReadService.cs`, `UserActivityService.cs`, `UserActivityRepository.cs`)
- **Admin Panel**: `store-panel` (`BehaviorService`, `behavior-adapters.ts`, `BehaviorAnalytics.tsx`, `UserBehaviorTab.tsx`, `UserActivityPanel.tsx`)

---

## 1. Live Endpoints Already Wired in `store-panel` Today

`store-panel` now connects directly to the real CQRS endpoints already implemented in `RetailEcommerce/src/External/Presentation/Controllers/ActivityController.cs`:

| Endpoint | Purpose in `store-panel` | Performance Profile |
|---|---|---|
| `GET /api/Activity/analytics/dashboard?fromDate=&toDate=&top=100` | Single unified cached read feeding Funnel, Catalog Gaps, Banner/Campaign ROAS, Web Vitals, and KPI Goal actuals | `< 20ms` (`IMemoryCache` 5–15m, reads pre-aggregated summary tables) |
| `GET /api/Activity/analytics/products?fromDate=&toDate=&top=200` | Product Merchandising Matrix (aggregated across dates by `productId`) | `< 20ms` cached summary table |
| `GET /api/Activity/analytics/search?fromDate=&toDate=&top=200&zeroResultsOnly=` | Top & zero-result search demand | `< 20ms` cached summary table |
| `GET /api/Activity/analytics/banners` & `campaigns` | Homepage banner CTR and UTM source/medium/campaign revenue & AOV | `< 20ms` cached summary table |
| `GET /api/Activity/analytics/web-vitals` | Core Web Vitals (`LCP`, `TTFB`, `CLS`, `INP`, `FCP`) pivoted by `(routeGroup, deviceType)` | `< 20ms` cached summary table |
| `GET /api/Activity?userId=&includeStitchedAnonymous=true&fromDate=&toDate=&page=&pageSize=20&eventType=` | Per-user stitched timeline (pre-login anonymous + authenticated history), active users directory, and Live Raw Event Explorer | Indexed paged query (`pageSize <= 200`) |
| `POST /api/Activity/rollups/run?date=` | On-demand admin button ("بروزرسانی تجمیع امروز") to recompute daily rollups & evict cache | `Admin,Manager,Analytics,Developer` |
| `GET /api/Activity/ingestion/stats` | Live ingestion queue health badge (depth, capacity, flushed/dropped totals) | `Admin,Manager,Analytics,Developer` |

---

## 2. Critical Bugs & Mismatches to Fix in `RetailEcommerce` (High Priority)

These issues were verified by reading `RetailEcommerce` and `bazaar-azad` side by side:

### P0 — Security: Add `[Authorize]` to Activity Read Endpoints
- **File**: `RetailEcommerce/src/External/Presentation/Controllers/ActivityController.cs`
- **Issue**: `GET /api/Activity`, `GET /api/Activity/summary`, and all `GET /api/Activity/analytics/*` + `rollups/*` actions currently have **no `[Authorize]` attribute** (only `RunDailyRollup` and `GetIngestionStats` are protected).
- **Fix**: Apply `[Authorize(Roles = "Admin,Manager,Analytics,Developer")]` (or your granular permission policy) on all GET read/analytics endpoints while keeping `[AllowAnonymous]` strictly on `POST batch` / `POST track`.

### P1 — `checkout_friction` Is Silently Rejected at Ingestion
- **Storefront**: `bazaar-azad/src/pages/CheckoutPage.tsx` emits `eventType: "checkout_friction"` (`stage: "validation" | "submit"`, `step: 1 | 3`, `invalidField`).
- **Backend**: `RetailEcommerce/src/Core/Application/Common/ActivityEventNormalizer.cs` (`AllowedEventTypes`, lines 17–54) omits `"checkout_friction"`. `EnqueueBatch` increments `rejected++` and discards every checkout friction event.
- **Fix**: Add `"checkout_friction"` to both `AllowedEventTypes` and `CriticalPriorityTypes`.

### P1 — `web_vitals` Events Are Silently Dropped During Rollup
- **Storefront**: `bazaar-azad/src/components/common/ActivityTrackerBootstrap.tsx` (lines 52–67) sends a single bundled `web_vitals` event per landing with `entityType: "performance"`, no `entityId`, and `metadata: { ttfbMs, domInteractiveMs, loadMs, lcpMs, cls, effectiveType }`.
- **Backend**: `ActivityRollupService.cs` (lines 173–183 & 325–336) requires `entityId` or `metadata.name/metric/metricName`, otherwise `NormalizeWebVitalName` returns `null` and drops the row — leaving `DailyWebVitals` permanently empty.
- **Workaround in `store-panel`**: When `DailyWebVitals` is empty, `store-panel` falls back to bounded `GET /api/Activity?eventType=web_vitals&pageSize=100` so admins still see live metrics.
- **Fix in `ActivityRollupService.cs`**: Expand bundled `web_vitals` metadata keys (`lcpMs` → `LCP`, `ttfbMs` → `TTFB`, `cls` → `CLS`, `inpMs` → `INP`, `fcpMs` → `FCP`) into individual `DailyWebVital` rows during `AggregateDateAsync`.

### P1 — `DailyProductMetrics` Always Has `PurchaseCount = 0` / `PurchaseRevenue = 0`
- **Storefront**: `CheckoutPage.tsx` emits `purchase` with `entityType: "order"`, `entityId: createdOrder.id`, and `metadata: { productIds: [...] }`.
- **Backend**: `ActivityRollupService.cs` (lines 97–115) only rolls up `EntityType == "product"`, so `purchase` events are never attributed to `DailyProductMetrics`.
- **Fix**: In `ActivityRollupService.AggregateDateAsync`, join that day's completed `Orders` / `OrderItems` (or explode `purchase` `metadata.productIds`) to populate `PurchaseCount`, `PurchaseQuantity`, and `PurchaseRevenue` per product.

### P2 — Multi-Day `Take(top)` Applied Before `GroupBy` in `ActivityAnalyticsReadService.cs`
- **Backend**: `QueryProductsAsync` (line 206), `QuerySearchesAsync` (line 258), and `QueryBannersAsync` (line 278) call `.OrderByDescending(MetricDateUtc).Take(top)` on **daily rows** across 7d/30d/90d windows instead of grouping across the date range first.
- **Fix**: Group by `ProductId`, `SearchTerm`, and `(BannerId, Placement, DeviceType)` across `[start, end]` in SQL before `.OrderByDescending(...).Take(top)`. (Until fixed, `store-panel` merges duplicate daily rows client-side.)

### P2 — Search Metadata Resilience
- In `ActivityRollupService.IsZeroResultSearch` (line 445), also check `root.TryGetProperty("isZeroResult", ...)` alongside `zeroResults` and `resultCount == 0`.

---

## 3. Recommended New Backend Endpoints & Rollup Extensions (Full Scale)

`store-panel` currently hydrates missing breakdowns from bounded `GET /api/Activity?pageSize=100` samples so all 6 panels work immediately. For large traffic volumes (90-day windows, 100k+ events/day), add these lightweight pre-aggregated endpoints in `RetailEcommerce`:

1. **Per-User Behavior Rollup (`GET /api/Activity/analytics/users`)**
   - Query: `fromDate`, `toDate`, `page=1`, `pageSize=20`, `segment=all|high_intent|cart_abandoner|friction_hit|zero_search`, `search=`
   - Returns server-paginated `UserBehaviorSummary` rows joined with `Users` (`fullName`, `username`, `phoneNumber`), including stitched anonymous sessions, total revenue, checkout friction count, and zero-result search count.
2. **Checkout Step & Friction Rollup (`DailyCheckoutStepMetrics` / `DailyCheckoutFrictionMetrics`)**
   - Expose in `GET /api/Activity/analytics/funnel` or `GET /api/Activity/analytics/checkout-friction` so `checkout_step:0 (auth_gate)` → `1..3` and field-level friction (`postalCode`, `phone`, `submit`) scale across 90 days without scanning raw events.
3. **Product & Banner Enrichment + Merchandising Signals**
   - Enrich `DailyProductMetricDto` with `productName`, `categoryName`, `coverImage`, `inStock`, `hasIntroduction`, `pricingStrategy`, `unitPrice`, and `oosVariantSelectCount` (`product_variant_select` with `inStock: false`), plus an `introComparison` (`hasIntroduction: true` vs `false`) summary.
   - Enrich `DailyBannerMetricDto` with `bannerName` and click-session-attributed `attributedOrders` / `attributedRevenue`.
4. **Filter Gap & Pricing/Promo Rollups**
   - `GET /api/Activity/analytics/filter-gaps?fromDate=&toDate=&top=50`: aggregates `filter_applied` where `isZeroResult == true` by `(categorySlug, brands, attrKeys)`.
   - `GET /api/Activity/analytics/pricing-promo?fromDate=&toDate=&top=50`: aggregates `product_view` / `add_to_cart` / `purchase` by `pricingStrategy` (`fifo`, `latest`, `lowest`, `average`) plus `promo_code_attempt` success/fail breakdown.
5. **Server-Persisted KPI Goals (`GET/POST/DELETE /api/Activity/goals`)**
   - Optional `BehaviorGoals` table so team & per-user KPI targets sync across all admin browsers instead of `localStorage` fallback.

---

## 4. Lightweight Storefront (`bazaar-azad`) Polish (Optional, 0 Extra Requests)
- `BasketPage.tsx`: include normalized `code` and `failReason` alongside `applied` in `promo_code_attempt` once backend promo validation is active.
- `ActivityTrackerBootstrap.tsx`: include `routeGroup` in `web_vitals` metadata (already computed by `classifyRoute`).
- `ProductCard.tsx`: pass `source: "search"` when clicked from search results so `DailySearchMetrics.ClickThroughCount` populates automatically.
