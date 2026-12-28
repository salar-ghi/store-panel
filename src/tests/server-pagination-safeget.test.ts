import { describe, it, expect, vi, beforeEach } from 'bun:test';
import apiClient from '@/lib/api-client';
import { safeGet, FinanceService } from '@/services/finance-service';
import { UserService } from '@/services/user-service';
import { WarehouseService } from '@/services/warehouse-service';
import { OrderService, normalizeOrder } from '@/services/order-service';
import { formatOrderPersianDate } from '@/lib/persian-date';
import type { Order } from '@/types/order';

describe('Server-side pagination and safeGet improvements', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('safeGet error logging and notification', () => {
    it('returns fallback and logs error on failure', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(apiClient, 'get').mockRejectedValueOnce(new Error('Network error'));

      const result = await safeGet('/api/finance/branches', [{ id: '1', name: 'Fallback Branch', code: 'FB', type: 'online', isActive: true }]);

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Fallback Branch');
      expect(consoleErrorSpy).toHaveBeenCalled();
    });

    it('returns normalized data when call succeeds', async () => {
      vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
        data: [{ id: 'branch-1', name: 'Tehran Central', code: 'TC', type: 'supermarket', isActive: true }],
      });

      const result = await FinanceService.getBranches();
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Tehran Central');
    });
  });

  describe('FinanceService.getTransactions pagination', () => {
    it('passes pagination and filter parameters to API', async () => {
      let capturedConfig: any = null;
      vi.spyOn(apiClient, 'get').mockImplementationOnce(async (_url: string, config: any) => {
        capturedConfig = config;
        return {
          data: {
            items: [
              { id: 'tx-1', code: 'TX-001', type: 'sale', status: 'approved', amount: 50000, currency: 'IRR', method: 'card', accountId: 'acc1', branchId: 'b1', date: '2025-01-01' },
            ],
            totalCount: 42,
            pageIndex: 2,
            pageSize: 15,
          },
        };
      });

      const res = await FinanceService.getTransactions({
        pageIndex: 2,
        pageSize: 15,
        search: 'TX-001',
        sortBy: 'amount_desc',
        type: 'sale',
        status: 'approved',
        branchId: 'b1',
      });

      expect(capturedConfig?.params).toEqual({
        pageIndex: 2,
        pageSize: 15,
        search: 'TX-001',
        sortBy: 'amount_desc',
        type: 'sale',
        status: 'approved',
        branchId: 'b1',
      });
      expect(res.totalCount).toBe(42);
      expect(res.pageIndex).toBe(2);
      expect(res.pageSize).toBe(15);
      expect(res.items).toHaveLength(1);
    });

    it('handles plain array response fallback gracefully', async () => {
      vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
        data: [
          { id: 'tx-2', code: 'TX-002', type: 'expense', status: 'completed', amount: 20000, currency: 'IRR', method: 'cash', accountId: 'acc1', branchId: 'b1', date: '2025-01-01' },
        ],
      });

      const res = await FinanceService.getTransactions({ pageIndex: 1, pageSize: 10 });
      expect(res.items).toHaveLength(1);
      expect(res.totalCount).toBe(1);
      expect(res.pageIndex).toBe(1);
      expect(res.pageSize).toBe(10);
    });
  });

  describe('UserService.getPagedUsers', () => {
    it('passes pagination parameters and computes isAdmin', async () => {
      let capturedConfig: any = null;
      vi.spyOn(apiClient, 'get').mockImplementationOnce(async (_url: string, config: any) => {
        capturedConfig = config;
        return {
          data: {
            items: [
              { id: 'u1', username: 'admin_user', phoneNumber: '09120000000', roles: ['Manager'] },
              { id: 'u2', username: 'regular_user', phoneNumber: '09121111111', roles: ['User'] },
            ],
            totalCount: 100,
            pageIndex: 3,
            pageSize: 20,
          },
        };
      });

      const res = await UserService.getPagedUsers({
        pageIndex: 3,
        pageSize: 20,
        search: 'admin',
        sortBy: 'username_asc',
      });

      expect(capturedConfig?.params).toEqual({
        pageIndex: 3,
        pageSize: 20,
        search: 'admin',
        sortBy: 'username_asc',
      });
      expect(res.totalCount).toBe(100);
      expect(res.items[0].isAdmin).toBe(true);
      expect(res.items[1].isAdmin).toBe(false);
    });
  });

  describe('WarehouseService.getPaged', () => {
    it('sends pagination queries and returns paged result', async () => {
      let capturedConfig: any = null;
      vi.spyOn(apiClient, 'get').mockImplementationOnce(async (_url: string, config: any) => {
        capturedConfig = config;
        return {
          data: {
            items: [
              { id: 1, name: 'Warehouse A', address: 'Tehran', capacity: 5000, currentOccupancy: 200, isActive: true },
            ],
            totalCount: 15,
            pageIndex: 1,
            pageSize: 10,
          },
        };
      });

      const res = await WarehouseService.getPaged({
        pageIndex: 1,
        pageSize: 10,
        search: 'Warehouse A',
      });

      expect(capturedConfig?.params).toEqual({
        pageIndex: 1,
        pageSize: 10,
        search: 'Warehouse A',
      });
      expect(res.totalCount).toBe(15);
      expect(res.items).toHaveLength(1);
    });
  });

  describe('OrderService normalization & lazy detail loading', () => {
    it('normalizeOrder defaults missing items/customer and preserves itemCount/totalItems', () => {
      const slim = normalizeOrder({
        id: 'ORD-1',
        itemCount: 4,
        total: 250000,
        status: 'pending',
        date: '2026-12-28',
      } as unknown as Order);

      expect(slim.items).toEqual([]);
      expect(slim.itemCount).toBe(4);
      expect(slim.customer).toBe('');

      const viaTotalItems = normalizeOrder({
        id: 'ORD-2',
        customer: 'سارا',
        totalItems: 7,
        total: 100000,
        status: 'approved',
        date: '2026-12-28',
      });
      expect(viaTotalItems.items).toEqual([]);
      expect(viaTotalItems.itemCount).toBe(7);
    });

    it('OrderService.listPaged normalizes slim rows lacking items[]', async () => {
      OrderService.pagingSupport = 'unknown';
      vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
        data: {
          items: [
            { id: 'ORD-10', customer: 'مهدی', itemCount: 3, total: 500000, status: 'pending', date: '2026-12-28' },
          ],
          totalCount: 1,
          pageIndex: 1,
          pageSize: 20,
        },
      });

      const paged = await OrderService.listPaged({ page: 1, pageSize: 20 });
      expect(paged.items[0].items).toEqual([]);
      expect(paged.items[0].itemCount).toBe(3);
    });

    it('OrderService.getById fetches and normalizes full order details from /api/Order/admin/orders/{id}', async () => {
      let requestedUrl = '';
      vi.spyOn(apiClient, 'get').mockImplementationOnce(async (url: string) => {
        requestedUrl = url;
        return {
          data: {
            success: true,
            data: {
              id: 'ORD-42',
              customer: 'رضا کریمی',
              customerAddress: 'تهران، خیابان ولیعصر',
              total: 1200000,
              status: 'approved',
              date: '2026-12-28',
              items: [
                {
                  id: 'line-1',
                  productId: 101,
                  productName: 'گوشی تست',
                  categoryId: 1,
                  categoryName: 'موبایل',
                  brandId: 2,
                  brandName: 'سامسونگ',
                  quantity: 2,
                  unitPrice: 600000,
                  totalPrice: 1200000,
                },
              ],
            },
          },
        };
      });

      const detail = await OrderService.getById('ORD-42');
      expect(requestedUrl).toBe('/api/Order/admin/orders/ORD-42');
      expect(detail.customerAddress).toBe('تهران، خیابان ولیعصر');
      expect(detail.items).toHaveLength(1);
      expect(detail.itemCount).toBe(1);
    });

    it('formatOrderPersianDate formats YYYY-MM-DD, ISO timestamps with optional time, and invalid/empty dates safely', () => {
      expect(formatOrderPersianDate(null)).toBe('—');
      expect(formatOrderPersianDate(undefined)).toBe('—');
      expect(formatOrderPersianDate('')).toBe('—');
      expect(formatOrderPersianDate('   ')).toBe('—');
      expect(formatOrderPersianDate('not-a-date')).toBe('—');
      expect(formatOrderPersianDate('0001-01-01T00:00:00')).toBe('—');
      expect(formatOrderPersianDate('2026-02-31')).toBe('—');

      // Date-only string parsed as local calendar date (no UTC ±1 day shift)
      expect(formatOrderPersianDate('2026-12-28')).toBe('۱۴۰۵/۱۰/۰۷');
      expect(formatOrderPersianDate('2026-12-28', { includeTime: true })).toBe('۱۴۰۵/۱۰/۰۷');

      // Full timestamp with local time component
      const withTime = formatOrderPersianDate('2026-12-28T14:35:00', { includeTime: true });
      expect(withTime).toBe('۱۴۰۵/۱۰/۰۷ - ۱۴:۳۵');
      expect(formatOrderPersianDate('2026-12-28T14:35:00')).toBe('۱۴۰۵/۱۰/۰۷');

      // normalizeOrder promotes orderDate into date when date is omitted
      const normalized = normalizeOrder({
        id: 'ORD-55',
        customer: 'امیر',
        orderDate: '2026-12-28T09:15:00',
        total: 100000,
        status: 'pending',
      } as unknown as Order);
      expect(normalized.date).toBe('2026-12-28T09:15:00');
      expect(formatOrderPersianDate(normalized.orderDate ?? normalized.date)).toBe('۱۴۰۵/۱۰/۰۷');
    });
  });
});
