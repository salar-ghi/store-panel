import { describe, it, expect, beforeEach, afterEach, mock } from 'bun:test';
import type { AxiosResponse } from 'axios';
import apiClient from '@/lib/api-client';
import { PromotionService } from '@/services/promotion-service';
import {
  evaluateDiscount,
  formatDiscountBranchBadge,
  formatDiscountScopeBadge,
} from '@/lib/discount-eval';
import { normalizeDiscountScope } from '@/types/promotion';
import type { Discount } from '@/types/promotion';
import type { OrderItem } from '@/types/order';

const mockResponse = <T>(data: T) => Promise.resolve({ data } as AxiosResponse<T>);

const baseDiscount = (overrides: Partial<Discount> = {}): Discount => ({
  id: 'd-1',
  code: 'PROMO20',
  discountType: 'percentage',
  amount: 20,
  startDate: '2025-01-01T00:00:00Z',
  endDate: '2030-01-01T00:00:00Z',
  usedCount: 3,
  maxUsage: 10,
  isActive: true,
  status: 'active',
  ...overrides,
});

const sampleItems: OrderItem[] = [
  {
    id: 'item-1',
    productId: 101,
    productName: 'آیفون ۱۶',
    categoryId: 10,
    categoryName: 'موبایل',
    brandId: 5,
    brandName: 'اپل',
    quantity: 1,
    unitPrice: 1_000_000,
    totalPrice: 1_000_000,
  },
];

describe('Promotions rule engine & POS server verification', () => {
  let originalPost: typeof apiClient.post;

  beforeEach(() => {
    originalPost = apiClient.post;
  });

  afterEach(() => {
    apiClient.post = originalPost;
  });

  it('normalizes both nested scope and flat API scope fields for editing', () => {
    expect(
      normalizeDiscountScope({
        scopeType: 'brands',
        brandIds: [5, 8],
      }),
    ).toEqual({
      type: 'brands',
      categoryIds: undefined,
      brandIds: [5, 8],
      productIds: undefined,
      userIds: undefined,
      roleIds: undefined,
    });

    expect(
      normalizeDiscountScope({
        scope: { type: 'categories', categoryIds: [10] },
      }),
    ).toEqual({
      type: 'categories',
      categoryIds: [10],
      brandIds: undefined,
      productIds: undefined,
      userIds: undefined,
      roleIds: undefined,
    });
  });

  it('formats human-readable Persian scope and branch badges', () => {
    const maps = {
      brands: new Map([[5, 'اپل']]),
      categories: new Map([[10, 'موبایل']]),
      users: new Map([['u-1', 'علی']]),
      branches: new Map([
        ['br-1', 'شعبه مرکزی'],
        ['br-2', 'شعبه غرب'],
      ]),
    };

    expect(
      formatDiscountScopeBadge(baseDiscount({ scope: { type: 'brands', brandIds: [5] } }), maps),
    ).toBe('برند اپل (۱ برند)');
    expect(
      formatDiscountScopeBadge(
        baseDiscount({ scope: { type: 'categories', categoryIds: [10, 11] } }),
        maps,
      ),
    ).toBe('دسته‌بندی موبایل (۲ دسته)');
    expect(
      formatDiscountScopeBadge(
        baseDiscount({ scope: { type: 'users', userIds: ['u-1', 'u-2', 'u-3', 'u-4', 'u-5'] } }),
        maps,
      ),
    ).toBe('کاربران ویژه علی (۵ کاربر)');
    expect(formatDiscountScopeBadge(baseDiscount({ scope: { type: 'all' } }), maps)).toBe(
      'همه سفارش‌ها',
    );

    expect(formatDiscountBranchBadge(['br-1'], maps.branches)).toBe('شعبه مرکزی');
    expect(formatDiscountBranchBadge(['br-1', 'br-2'], maps.branches)).toBe('شعبه مرکزی (+۱ شعبه)');
    expect(formatDiscountBranchBadge([], maps.branches)).toBeNull();
  });

  it('applies maxDiscountAmount, allowedChannel, and branchIds in preview evaluation', () => {
    const capped = baseDiscount({ maxDiscountAmount: 100_000 });
    expect(
      evaluateDiscount(capped, {
        items: sampleItems,
        subtotal: 1_000_000,
        channel: 'pos',
      }).amount,
    ).toBe(100_000);

    const onlineOnly = baseDiscount({ allowedChannel: 'online' });
    expect(
      evaluateDiscount(onlineOnly, {
        items: sampleItems,
        subtotal: 1_000_000,
        channel: 'pos',
      }).eligible,
    ).toBe(false);

    const branchScoped = baseDiscount({ branchIds: ['br-1'] });
    expect(
      evaluateDiscount(branchScoped, {
        items: sampleItems,
        subtotal: 1_000_000,
        branchId: 'br-2',
        channel: 'pos',
      }).eligible,
    ).toBe(false);
    expect(
      evaluateDiscount(branchScoped, {
        items: sampleItems,
        subtotal: 1_000_000,
        branchId: 'br-1',
        channel: 'pos',
      }).eligible,
    ).toBe(true);
  });

  it('calls POST /api/Promotion/discounts/calculate with customer, branch, pos channel, and items', async () => {
    let capturedUrl = '';
    let capturedBody: unknown = null;
    apiClient.post = mock((url: string, body: unknown) => {
      capturedUrl = url;
      capturedBody = body;
      return mockResponse({
        valid: true,
        code: 'PROMO20',
        discountAmount: 150_000,
        qualifiedItemIds: ['item-1'],
        payableTotal: 850_000,
      });
    }) as typeof apiClient.post;

    const payload = {
      code: 'PROMO20',
      customerId: 'cust-1',
      branchId: 'br-1',
      channel: 'pos' as const,
      subtotal: 1_000_000,
      items: sampleItems.map((i) => ({
        itemId: i.id,
        productId: i.productId,
        categoryId: i.categoryId,
        brandId: i.brandId,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        totalPrice: i.totalPrice,
      })),
    };

    const res = await PromotionService.calculateDiscount(payload);
    expect(capturedUrl).toBe('/api/Promotion/discounts/calculate');
    expect(capturedBody).toEqual(payload);
    expect(res.discountAmount).toBe(150_000);
    expect(res.qualifiedItemIds).toEqual(['item-1']);
  });
});
