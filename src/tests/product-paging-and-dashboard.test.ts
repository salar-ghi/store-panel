import { describe, it, expect, vi, beforeEach } from 'bun:test';
import apiClient from '@/lib/api-client';
import { ProductService, buildProductQueryParams } from '@/services/product-service';
import {
  computeCatalogHealth,
  computeDashboardInsights,
  computeProductMarginPercent,
  findPeakOrderWindow,
  formatCompactToman,
} from '@/lib/dashboard-insights';
import { getProductMargin, getStockHealth, parseFacetState } from '@/lib/product-facets';
import { AnalyticsOverview } from '@/types/analytics';
import { Product } from '@/types/product';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 1,
    name: 'گوشی تست',
    description: 'توضیحات',
    categoryId: 10,
    brandId: 20,
    supplierId: 1,
    status: 'active',
    availability: 'available',
    price: 1_000_000,
    stockQuantity: 15,
    reorderLevel: 5,
    ...overrides,
  };
}

describe('ProductService.getPaged & buildProductQueryParams', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    ProductService.pagingSupport = 'unknown';
  });

  it('builds clean query params omitting empty search and undefined filters', () => {
    const params = buildProductQueryParams({
      page: 2,
      pageSize: 20,
      search: '   ',
      categoryId: 5,
      sortBy: 'stock_asc',
      brands: ['samsung', 'apple'],
      inStock: true,
      status: 'active',
      stockHealth: 'low',
    });

    expect(params).toEqual({
      page: 2,
      pageIndex: 2,
      pageSize: 20,
      categoryId: 5,
      sortBy: 'stock_asc',
      brands: 'samsung,apple',
      inStock: true,
      status: 'active',
      stockHealth: 'low',
    });
    expect('search' in params).toBe(false);
  });

  it('requests GET /api/Product/products with paging params and returns serverPaged=true for paged envelope', async () => {
    let capturedConfig: any = null;
    vi.spyOn(apiClient, 'get').mockImplementationOnce(async (_url: string, config: any) => {
      capturedConfig = config;
      return {
        data: {
          items: [makeProduct({ id: 101, name: 'عطر اصل' })],
          totalCount: 245,
          pageIndex: 3,
          pageSize: 20,
          totalPages: 13,
        },
      };
    });

    const res = await ProductService.getPaged({
      page: 3,
      pageSize: 20,
      search: 'عطر',
      categoryId: 7,
    });

    expect(capturedConfig?.params).toEqual({
      page: 3,
      pageIndex: 3,
      pageSize: 20,
      search: 'عطر',
      categoryId: 7,
    });
    expect(res.serverPaged).toBe(true);
    expect(ProductService.pagingSupport).toBe('server');
    expect(res.totalCount).toBe(245);
    expect(res.pageIndex).toBe(3);
    expect(res.pageSize).toBe(20);
    expect(res.totalPages).toBe(13);
    expect(res.items).toHaveLength(1);
    expect(res.items[0].name).toBe('عطر اصل');
  });

  it('falls back cleanly with serverPaged=false when backend returns a plain array', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: [makeProduct({ id: 1 }), makeProduct({ id: 2 })],
    });

    const res = await ProductService.getPaged({ page: 1, pageSize: 20 });

    expect(res.serverPaged).toBe(false);
    expect(ProductService.pagingSupport).toBe('client');
    expect(res.items).toHaveLength(2);
    expect(res.totalCount).toBe(2);
  });
});

describe('Dashboard Executive Insights & Product Health', () => {
  it('formats Toman amounts cleanly across thousand, million, and billion scales', () => {
    expect(formatCompactToman(850)).toContain('۸۵۰');
    expect(formatCompactToman(450_000)).toContain('۴۵۰ هزار تومان');
    expect(formatCompactToman(12_500_000)).toContain('۱۲٫۵ میلیون تومان');
    expect(formatCompactToman(2_400_000_000)).toContain('۲٫۴ میلیارد تومان');
  });

  it('computes margin percent and stock health accurately', () => {
    const healthy = makeProduct({
      stockQuantity: 20,
      reorderLevel: 5,
      prices: [
        {
          amount: 200_000,
          costPrice: 150_000,
          currency: 'IRT',
          pricingTier: 'retail',
          effectiveDate: '2026-01-01',
          quantity: 20,
        },
      ],
    });
    const low = makeProduct({ id: 2, stockQuantity: 3, reorderLevel: 5 });
    const out = makeProduct({ id: 3, stockQuantity: 0, reorderLevel: 5 });

    expect(computeProductMarginPercent(healthy)).toBe(25);
    expect(getProductMargin(healthy)).toBe(25);
    expect(getStockHealth(healthy)).toBe('ok');
    expect(getStockHealth(low)).toBe('low');
    expect(getStockHealth(out)).toBe('out');

    const health = computeCatalogHealth([healthy, low, out]);
    expect(health.totalShown).toBe(3);
    expect(health.healthyStockCount).toBe(1);
    expect(health.lowStockCount).toBe(1);
    expect(health.outOfStockCount).toBe(1);
  });

  it('finds peak order window and generates actionable revenue/stock/return insights', () => {
    const overview: AnalyticsOverview = {
      kpis: {
        revenue: 42_000_000,
        orders: 120,
        customers: 95,
        avgOrder: 350_000,
        revenueChange: 14,
        ordersChange: 9,
        customersChange: 6,
        avgOrderChange: 4,
        conversionRate: 3.4,
        returnRate: 2.1,
      },
      sales: [
        { name: 'شنبه', sales: 20_000_000, orders: 60, profit: 5_000_000 },
        { name: 'یکشنبه', sales: 22_000_000, orders: 60, profit: 5_500_000 },
      ],
      revenueComparison: [],
      profitMargin: [{ name: 'هفته ۱', margin: 25, revenue: 42_000_000, cost: 31_500_000 }],
      growthTrend: [],
      categoryDistribution: [
        { name: 'عطر و ادکلن', value: 30_000_000, color: '#000', fill: '#000' },
        { name: 'موبایل', value: 12_000_000, color: '#111', fill: '#111' },
      ],
      topProducts: [{ name: 'ادکلن بلو شنل', sales: 14_000_000, quantity: 20 }],
      brandPerformance: [],
      supplierStats: [],
      inventoryStatus: [],
      ordersHeatmap: [
        { day: 'پنج‌شنبه', hours: [1, 3, 5, 10, 14, 18, 42, 12] },
      ],
      customerSegments: [],
      orderStatus: [],
      returnRate: [{ category: 'پوشاک', rate: 7.5, returns: 9 }],
      monthlyTargets: [{ name: 'فروش ماه', current: 42_000_000, target: 60_000_000, unit: 'تومان' }],
      paymentMethods: [],
    };

    const peak = findPeakOrderWindow(overview.ordersHeatmap);
    expect(peak).toEqual({ day: 'پنج‌شنبه', hourLabel: '۱۸:۰۰', orders: 42 });

    const summary = computeDashboardInsights(overview, [
      makeProduct({ id: 1, stockQuantity: 0 }),
      makeProduct({ id: 2, stockQuantity: 2, reorderLevel: 5 }),
    ]);

    expect(summary.netProfitTotal).toBe(10_500_000);
    expect(summary.grossMarginPercent).toBe(25);
    expect(summary.topCategory?.name).toBe('عطر و ادکلن');
    expect(summary.topCategory?.sharePercent).toBe(71);
    expect(summary.insights.map((i) => i.id)).toEqual([
      'stock-protection',
      'golden-hour',
      'return-leakage',
      'hero-product',
    ]);
  });

  it('ignores reserved page, size, focus, and view params in parseFacetState', () => {
    const sp = new URLSearchParams('q=phone&page=2&size=50&focus=low_stock&view=grid&color=black');
    const parsed = parseFacetState(sp);

    expect(parsed.q).toBe('phone');
    expect(parsed.attrs).toEqual({ color: ['black'] });
  });
});
