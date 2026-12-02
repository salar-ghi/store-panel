import { describe, it, expect, vi, beforeEach } from 'bun:test';
import apiClient from '@/lib/api-client';
import {
  BehaviorService,
  DEFAULT_BEHAVIOR_PAGE_SIZE,
  buildBehaviorQueryParams,
} from '@/services/behavior-service';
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
} from '@/lib/behavior-adapters';
import {
  classifyUserBehaviorRisk,
  diagnoseMerchandisingRow,
  evaluateBehaviorGoal,
  rateCls,
  rateLcp,
  rateTtfb,
} from '@/lib/behavior-analytics';
import { BEHAVIOR_QUERY_OPTIONS } from '@/hooks/use-behavior-analytics';
import {
  ApiUserActivityDto,
  BehaviorGoal,
  ProductMerchandisingRow,
  UserBehaviorSummary,
} from '@/types/behavior';

function makeRawActivity(overrides: Partial<ApiUserActivityDto>): ApiUserActivityDto {
  return {
    id: 1,
    eventId: 'ev-1',
    eventType: 'page_view',
    action: 'page_view',
    platform: 'bazaar-azad',
    occurredAtUtc: '2026-12-01T10:00:00.000Z',
    deviceType: 'mobile',
    sessionId: 'sess-1',
    anonymousId: 'anon-1',
    ...overrides,
  };
}

describe('Behavior Tracking Service, Live /api/Activity Adapters & Analytics Logic', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('Query discipline & UTC date window conversion', () => {
    it('enforces 5-minute staleTime and disables window focus refetch', () => {
      expect(BEHAVIOR_QUERY_OPTIONS.staleTime).toBe(5 * 60 * 1000);
      expect(BEHAVIOR_QUERY_OPTIONS.refetchOnWindowFocus).toBe(false);
    });

    it('converts 7d / 30d / 90d presets into exact inclusive UTC date bounds', () => {
      const ref = new Date('2026-12-10T14:30:00.000Z');
      const w7 = rangeToUtcDateWindow('7d', ref);
      expect(w7.fromDate).toBe('2026-12-04T00:00:00.000Z');
      expect(w7.toDate).toBe('2026-12-10T23:59:59.999Z');

      const w30 = rangeToUtcDateWindow('30d', ref);
      expect(w30.fromDate).toBe('2026-11-11T00:00:00.000Z');
    });

    it('defaults pageSize to 20, passes fromDate/toDate, and omits "all" filters', () => {
      expect(DEFAULT_BEHAVIOR_PAGE_SIZE).toBe(20);
      const params = buildBehaviorQueryParams({
        range: '7d',
        deviceType: 'all',
        page: 2,
        search: '   ',
        mode: 'all',
      });

      expect(params.page).toBe(2);
      expect(params.pageSize).toBe(20);
      expect(typeof params.fromDate).toBe('string');
      expect(typeof params.toDate).toBe('string');
      expect('deviceType' in params).toBe(false);
      expect('search' in params).toBe(false);
      expect('mode' in params).toBe(false);
    });
  });

  describe('bazaar-azad MetadataJson & RetailEcommerce Rollup Adapters', () => {
    it('parses bazaar-azad search, filter, checkout friction, promo, and web_vitals payloads', () => {
      const frictionEv = mapApiActivityToEvent(
        makeRawActivity({
          id: 11,
          eventType: 'checkout_friction',
          entityType: 'checkout',
          entityId: '1',
          metadataJson: JSON.stringify({
            stage: 'validation',
            step: 1,
            invalidField: 'postalCode',
          }),
        }),
      );
      expect(frictionEv.checkoutStep).toBe(1);
      expect(frictionEv.frictionField).toBe('postalCode');
      expect(frictionEv.frictionReason).toBe('خطای اعتبارسنجی فرم تسویه');

      const filterEv = mapApiActivityToEvent(
        makeRawActivity({
          id: 12,
          eventType: 'filter_applied',
          entityType: 'category',
          entityId: 'mobiles',
          quantity: 0,
          metadataJson: JSON.stringify({
            categorySlug: 'mobiles',
            resultCount: 0,
            isZeroResult: true,
            brands: 'Samsung',
            attrKeys: 'ram,storage',
            inStock: true,
          }),
        }),
      );
      expect(filterEv.isZeroResult).toBe(true);
      expect(filterEv.categoryName).toBe('mobiles');
      expect(filterEv.filterAttributes).toContain('Samsung');
      expect(filterEv.filterAttributes).toContain('ram,storage');

      const vitalsEv = mapApiActivityToEvent(
        makeRawActivity({
          id: 13,
          eventType: 'web_vitals',
          entityType: 'performance',
          path: '/product/42',
          value: 2400,
          metadataJson: JSON.stringify({
            lcpMs: 2400,
            ttfbMs: 520,
            cls: 0.04,
            effectiveType: '4g',
          }),
        }),
      );
      expect(vitalsEv.routeGroup).toBe('product');
      expect(vitalsEv.lcpMs).toBe(2400);
      expect(vitalsEv.ttfbMs).toBe(520);
      expect(vitalsEv.cls).toBe(0.04);
      expect(vitalsEv.amount).toBeUndefined();
    });

    it('merges multi-day DailyProductMetrics by productId and enriches raw PDP/OOS variant signals', () => {
      const result = aggregateMerchandisingFromDailyRows(
        [
          {
            metricDateUtc: '2026-12-01T00:00:00Z',
            productId: '42',
            impressions: 100,
            clicks: 4,
            quickViews: 2,
            views: 30,
            addToCartCount: 3,
            removeFromCartCount: 1,
            wishlistToggles: 2,
            purchaseCount: 1,
            purchaseQuantity: 1,
            purchaseRevenue: 5_000_000,
            uniqueSessions: 25,
          },
          {
            metricDateUtc: '2026-12-02T00:00:00Z',
            productId: '42',
            impressions: 150,
            clicks: 6,
            quickViews: 1,
            views: 20,
            addToCartCount: 2,
            removeFromCartCount: 0,
            wishlistToggles: 1,
            purchaseCount: 1,
            purchaseQuantity: 2,
            purchaseRevenue: 10_000_000,
            uniqueSessions: 18,
          },
        ],
        {
          rawProductViews: [
            makeRawActivity({
              eventType: 'product_view',
              entityType: 'product',
              entityId: '42',
              value: 5_000_000,
              metadataJson: JSON.stringify({
                category: 'موبایل',
                inStock: false,
                hasIntroduction: true,
                pricingStrategy: 'fifo',
              }),
            }),
          ],
          rawVariantSelects: [
            makeRawActivity({
              eventType: 'product_variant_select',
              entityType: 'product',
              entityId: '42',
              metadataJson: JSON.stringify({ inStock: false, variantName: 'رنگ', optionName: 'مشکی' }),
            }),
          ],
        },
      );

      expect(result.items).toHaveLength(1);
      const item = result.items[0];
      expect(item.productId).toBe('42');
      expect(item.impressions).toBe(250);
      expect(item.clicks).toBe(10);
      expect(item.ctrPct).toBe(4);
      expect(item.views).toBe(50);
      expect(item.addToCarts).toBe(5);
      expect(item.revenue).toBe(15_000_000);
      expect(item.inStock).toBe(false);
      expect(item.oosVariantSelects).toBe(1);
      expect(item.hasIntroduction).toBe(true);
      expect(item.pricingStrategy).toBe('fifo');
      expect(result.introComparison.withIntroViews).toBe(50);
      expect(result.introComparison.withIntroAddToCartPct).toBe(10);
    });

    it('pivots DailyWebVitalDto rows AND falls back cleanly to raw bazaar-azad web_vitals events', () => {
      const fromRollup = aggregateWebVitals(
        [
          {
            metricDateUtc: '2026-12-01T00:00:00Z',
            metricName: 'LCP',
            routeGroup: 'home',
            deviceType: 'mobile',
            sampleCount: 40,
            avgValue: 2100,
            p50Value: 1900,
            p75Value: 2350,
            p95Value: 3200,
            goodCount: 32,
            needsImprovementCount: 6,
            poorCount: 2,
          },
          {
            metricDateUtc: '2026-12-01T00:00:00Z',
            metricName: 'TTFB',
            routeGroup: 'home',
            deviceType: 'mobile',
            sampleCount: 40,
            avgValue: 450,
            p50Value: 400,
            p75Value: 620,
            p95Value: 1100,
            goodCount: 35,
            needsImprovementCount: 4,
            poorCount: 1,
          },
        ],
        [],
        'all',
      );
      expect(fromRollup.rows).toHaveLength(1);
      expect(fromRollup.mobileP75LcpMs).toBe(2350);
      expect(fromRollup.mobileP75TtfbMs).toBe(620);

      // Fallback when DailyWebVitals is empty (due to bazaar-azad bundled metadata)
      const fromRaw = aggregateWebVitals([], [], 'all', [
        makeRawActivity({
          eventType: 'web_vitals',
          deviceType: 'mobile',
          path: '/',
          metadataJson: JSON.stringify({ lcpMs: 2000, ttfbMs: 400, cls: 0.05 }),
        }),
        makeRawActivity({
          eventType: 'web_vitals',
          deviceType: 'mobile',
          path: '/',
          metadataJson: JSON.stringify({ lcpMs: 3000, ttfbMs: 800, cls: 0.15 }),
        }),
      ]);
      expect(fromRaw.rows).toHaveLength(1);
      expect(fromRaw.mobileP75LcpMs).toBe(2750);
      expect(fromRaw.mobileP75TtfbMs).toBe(700);
      expect(fromRaw.mobileP75Cls).toBe(0.125);
    });

    it('aggregates funnel, catalog gaps, banners/campaigns, pricing/promo, and active users', () => {
      const funnel = aggregateFunnelFromDailyRows(
        [
          {
            metricDateUtc: '2026-12-01T00:00:00Z',
            deviceType: 'mobile',
            utmSource: 'instagram',
            sessions: 100,
            pageViews: 320,
            productViews: 80,
            addToCartSessions: 20,
            addToCartEvents: 25,
            checkoutStepSessions: 10,
            checkoutSteps: 18,
            purchaseSessions: 4,
            purchaseCount: 4,
            purchaseRevenue: 20_000_000,
          },
        ],
        'all',
      );
      expect(funnel.overallConversionPct).toBe(4);
      expect(funnel.mobileConversionPct).toBe(4);
      expect(funnel.totalRevenue).toBe(20_000_000);
      expect(funnel.steps).toHaveLength(5);

      const gaps = aggregateCatalogGaps(
        [
          {
            metricDateUtc: '2026-12-01T00:00:00Z',
            searchTerm: 'آیفون ۱۶',
            searchCount: 20,
            zeroResultCount: 15,
            clickThroughCount: 2,
            uniqueSessions: 14,
          },
        ],
        [
          {
            metricDateUtc: '2026-12-01T00:00:00Z',
            searchTerm: 'آیفون ۱۶',
            searchCount: 20,
            zeroResultCount: 15,
            clickThroughCount: 2,
            uniqueSessions: 14,
          },
        ],
      );
      // Must NOT double-count identical (date, term) rows appearing in both arrays
      expect(gaps.totalSearches).toBe(20);
      expect(gaps.zeroResultSearchCount).toBe(15);
      expect(gaps.zeroResultSearchRatePct).toBe(75);

      const roas = aggregateBannerCampaignRoas(
        [
          {
            metricDateUtc: '2026-12-01T00:00:00Z',
            bannerId: '5',
            placement: 'hero',
            deviceType: 'mobile',
            impressions: 200,
            clicks: 10,
            uniqueSessions: 180,
          },
        ],
        [
          {
            metricDateUtc: '2026-12-01T00:00:00Z',
            utmSource: 'instagram',
            utmMedium: 'story',
            utmCampaign: 'yalda',
            deviceType: 'mobile',
            sessions: 50,
            pageViews: 150,
            addToCartCount: 12,
            checkoutSteps: 8,
            purchaseCount: 5,
            purchaseRevenue: 15_000_000,
          },
        ],
      );
      expect(roas.banners[0].ctrPct).toBe(5);
      expect(roas.campaigns[0].conversionPct).toBe(10);
      expect(roas.campaigns[0].aov).toBe(3_000_000);

      const promo = aggregatePricingPromoFromEvents(
        [],
        [
          makeRawActivity({
            eventType: 'add_to_cart',
            value: 1_000_000,
            quantity: 2,
            metadataJson: JSON.stringify({ pricingStrategy: 'lowest' }),
          }),
        ],
        [
          makeRawActivity({
            eventType: 'promo_code_attempt',
            value: 2_000_000,
            metadataJson: JSON.stringify({ code: 'YALDA', applied: true }),
          }),
        ],
      );
      expect(promo.strategies[0].pricingStrategy).toBe('lowest');
      expect(promo.overallPromoSuccessPct).toBe(100);

      const users = aggregateUsersFromRawActivities([
        makeRawActivity({ userId: 'u-1', eventType: 'product_view' }),
        makeRawActivity({ userId: 'u-1', eventType: 'add_to_cart' }),
        makeRawActivity({ userId: null, anonymousId: 'anon-99', eventType: 'search_performed', metadataJson: JSON.stringify({ query: 'تست', isZeroResult: true }) }),
      ]);
      expect(users.totalCount).toBe(2);
      expect(users.items[0].userId).toBe('u-1');
      expect(users.items[1].isAnonymous).toBe(true);
      expect(users.items[1].zeroResultSearches).toBe(1);
    });
  });

  describe('BehaviorService live /api/Activity endpoints & graceful fallback', () => {
    it('fetches stitched user timeline from GET /api/Activity with includeStitchedAnonymous=true', async () => {
      let capturedUrl = '';
      let capturedParams: Record<string, unknown> | undefined;

      vi.spyOn(apiClient, 'get').mockImplementationOnce(
        async (url: string, config?: { params?: Record<string, unknown> }) => {
          capturedUrl = url;
          capturedParams = config?.params;
          return {
            data: {
              items: [
                makeRawActivity({
                  id: 99,
                  userId: null,
                  anonymousId: 'anon-abc',
                  eventType: 'product_view',
                  entityType: 'product',
                  entityId: '15',
                }),
              ],
              totalCount: 1,
              page: 1,
              pageSize: 20,
              totalPages: 1,
            },
          };
        },
      );

      const res = await BehaviorService.getUserActivity('user-42', {
        range: '7d',
        page: 1,
        pageSize: 20,
      });

      expect(capturedUrl).toBe('/api/Activity');
      expect(capturedParams?.userId).toBe('user-42');
      expect(capturedParams?.includeStitchedAnonymous).toBe(true);
      expect(capturedParams?.pageSize).toBe(20);
      expect(res.items).toHaveLength(1);
      expect(res.items[0].productId).toBe('15');
    });

    it('returns endpointAvailable=false cleanly when /api/Activity/analytics/dashboard returns 404', async () => {
      vi.spyOn(apiClient, 'get').mockImplementation(async () => {
        throw { response: { status: 404 } };
      });

      const res = await BehaviorService.getFunnel({ range: '7d', deviceType: 'mobile' });

      expect(res.endpointAvailable).toBe(false);
      expect(res.data.steps).toEqual([]);
      expect(res.data.overallConversionPct).toBe(0);
    });

    it('persists behavior goals locally if /api/Activity/goals returns 404', async () => {
      const storage: Record<string, string> = {};
      (globalThis as unknown as { localStorage: Storage }).localStorage = {
        get length() {
          return Object.keys(storage).length;
        },
        clear: () => {
          Object.keys(storage).forEach((k) => delete storage[k]);
        },
        key: (index: number) => Object.keys(storage)[index] ?? null,
        getItem: (k: string) => storage[k] ?? null,
        setItem: (k: string, v: string) => {
          storage[k] = String(v);
        },
        removeItem: (k: string) => {
          delete storage[k];
        },
      };

      vi.spyOn(apiClient, 'post').mockRejectedValueOnce({ response: { status: 404 } });

      const created = await BehaviorService.createGoal({
        title: 'هدف تست موبایل',
        metricKey: 'mobile_p75_lcp_ms',
        targetValue: 2200,
        unit: 'ms',
        direction: 'lower_better',
        range: '7d',
        teamOwner: 'product',
      });

      expect(created.title).toBe('هدف تست موبایل');

      vi.spyOn(apiClient, 'get').mockRejectedValueOnce({ response: { status: 404 } });
      const fetched = await BehaviorService.getGoals();
      expect(fetched.persistedOnServer).toBe(false);
      expect(fetched.goals.some((g) => g.title === 'هدف تست موبایل')).toBe(true);
    });
  });

  describe('KPI Goal Evaluation, Merchandising, CWV & User Risk', () => {
    it('evaluates both higher_better and lower_better goals accurately', () => {
      const convGoal: BehaviorGoal = {
        id: '1',
        title: 'تبدیل',
        metricKey: 'funnel_conversion_pct',
        targetValue: 4,
        unit: '٪',
        direction: 'higher_better',
        range: '7d',
        teamOwner: 'product',
        createdAt: '2026-01-01',
      };
      expect(evaluateBehaviorGoal(convGoal, { funnel_conversion_pct: 4.5 })).toEqual({
        actualValue: 4.5,
        progressPct: 100,
        status: 'achieved',
      });
      expect(evaluateBehaviorGoal(convGoal, { funnel_conversion_pct: 3 })).toEqual({
        actualValue: 3,
        progressPct: 75,
        status: 'on_track',
      });

      const lcpGoal: BehaviorGoal = {
        id: '2',
        title: 'LCP',
        metricKey: 'mobile_p75_lcp_ms',
        targetValue: 2500,
        unit: 'ms',
        direction: 'lower_better',
        range: '7d',
        teamOwner: 'product',
        createdAt: '2026-01-01',
      };
      expect(evaluateBehaviorGoal(lcpGoal, { mobile_p75_lcp_ms: 2100 }).status).toBe('achieved');
      expect(evaluateBehaviorGoal(lcpGoal, { mobile_p75_lcp_ms: 2900 }).status).toBe('on_track');
      expect(evaluateBehaviorGoal(lcpGoal, { mobile_p75_lcp_ms: 4200 }).status).toBe('at_risk');
    });

    it('classifies Web Vitals thresholds accurately', () => {
      expect(rateLcp(2100)).toBe('good');
      expect(rateLcp(3200)).toBe('needs_improvement');
      expect(rateLcp(4500)).toBe('poor');
      expect(rateTtfb(600)).toBe('good');
      expect(rateTtfb(1200)).toBe('needs_improvement');
      expect(rateTtfb(2000)).toBe('poor');
      expect(rateCls(0.05)).toBe('good');
      expect(rateCls(0.18)).toBe('needs_improvement');
      expect(rateCls(0.32)).toBe('poor');
    });

    it('diagnoses product merchandising bottlenecks and user friction risk', () => {
      const baseRow: ProductMerchandisingRow = {
        productId: '10',
        productName: 'کالا',
        impressions: 500,
        clicks: 5,
        quickViews: 2,
        ctrPct: 1.0,
        views: 100,
        addToCarts: 10,
        removeFromCarts: 1,
        wishlistToggles: 3,
        addToCartRatePct: 10,
        purchases: 3,
        purchaseQuantity: 3,
        purchaseRatePct: 3,
        revenue: 1_000_000,
        uniqueSessions: 60,
        inStock: true,
        oosVariantSelects: 0,
        hasIntroduction: false,
        lostRevenueEstimate: 0,
      };

      expect(diagnoseMerchandisingRow(baseRow)).toBe('low_ctr');
      expect(
        diagnoseMerchandisingRow({ ...baseRow, ctrPct: 4, inStock: false, oosVariantSelects: 8 }),
      ).toBe('restock_priority');
      expect(
        diagnoseMerchandisingRow({ ...baseRow, ctrPct: 4, addToCartRatePct: 2 }),
      ).toBe('weak_pdp');

      const highRiskUser: UserBehaviorSummary = {
        userId: 'u-9',
        sessionCount: 4,
        totalEvents: 22,
        productImpressions: 40,
        productViews: 15,
        addToCartCount: 3,
        checkoutStartCount: 2,
        purchaseCount: 0,
        totalRevenue: 0,
        zeroResultSearches: 1,
        checkoutFrictionCount: 2,
        promoAttempts: 1,
        conversionRatePct: 0,
        primaryDevice: 'mobile',
      };
      expect(classifyUserBehaviorRisk(highRiskUser).risk).toBe('high');
    });
  });
});
