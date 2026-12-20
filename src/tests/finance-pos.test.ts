import { describe, it, expect, beforeEach, afterEach, mock } from 'bun:test';
import type { AxiosResponse } from 'axios';
import { FinanceService, formatCurrency } from '@/services/finance-service';
import { OrderService } from '@/services/order-service';
import apiClient from '@/lib/api-client';
import { validatePosShiftSelection } from '@/types/order';
import type { Order } from '@/types/order';

const mockResponse = <T>(data: T) => Promise.resolve({ data } as AxiosResponse<T>);

describe('Multi-Store POS & Inter-Branch Financial Engine', () => {
  let originalGet: typeof apiClient.get;
  let originalPost: typeof apiClient.post;
  let originalPut: typeof apiClient.put;

  beforeEach(() => {
    originalGet = apiClient.get;
    originalPost = apiClient.post;
    originalPut = apiClient.put;
  });

  afterEach(() => {
    apiClient.get = originalGet;
    apiClient.post = originalPost;
    apiClient.put = originalPut;
  });

  describe('formatCurrency', () => {
    it('formats IRT amounts with تومان suffix and IRR with rial symbol', () => {
      expect(formatCurrency(250000, 'IRT')).toContain('تومان');
      expect(formatCurrency(250000, 'IRR')).toContain('﷼');
    });
  });

  describe('POS Shift validation for in-store sales', () => {
    it('requires an active shift when creating a physical_pos order', () => {
      expect(
        validatePosShiftSelection({
          channel: 'physical_pos',
          cashierShiftId: '',
          isEditing: false,
          openShiftIds: ['shift-1'],
        }),
      ).not.toBeNull();
    });

    it('rejects a shift that is not currently open', () => {
      expect(
        validatePosShiftSelection({
          channel: 'physical_pos',
          cashierShiftId: 'shift-closed',
          isEditing: false,
          openShiftIds: ['shift-open'],
        }),
      ).not.toBeNull();
    });

    it('accepts an active open shift for a new physical_pos order', () => {
      expect(
        validatePosShiftSelection({
          channel: 'physical_pos',
          cashierShiftId: 'shift-open',
          isEditing: false,
          openShiftIds: ['shift-open'],
        }),
      ).toBeNull();
    });

    it('does not block editing an existing physical_pos order or non-POS channels', () => {
      expect(
        validatePosShiftSelection({
          channel: 'physical_pos',
          cashierShiftId: 'shift-closed',
          isEditing: true,
          openShiftIds: ['shift-open'],
        }),
      ).toBeNull();
      expect(
        validatePosShiftSelection({
          channel: 'online',
          cashierShiftId: '',
          isEditing: false,
        }),
      ).toBeNull();
      expect(
        validatePosShiftSelection({
          channel: 'panel',
          cashierShiftId: '',
          isEditing: false,
        }),
      ).toBeNull();
    });
  });

  describe('POS Register, Shift, X/Z-Report & Transfer API calls', () => {
    it('queries registers, shifts, and branch-performance with normalized params', async () => {
      const getCalls: { url: string; params?: Record<string, unknown> }[] = [];
      apiClient.get = mock((url: string, config?: { params?: Record<string, unknown> }) => {
        getCalls.push({ url, params: config?.params });
        return mockResponse([]);
      }) as typeof apiClient.get;

      await FinanceService.getRegisters('all');
      await FinanceService.getRegisters('br-2');
      await FinanceService.getShifts({ branchId: 'br-2', status: 'Open' });
      await FinanceService.getBranchPerformance({ branchId: 'br-2', from: '2026-01-01', to: '2026-02-01' });

      expect(getCalls[0]).toEqual({ url: '/api/finance/registers', params: undefined });
      expect(getCalls[1]).toEqual({ url: '/api/finance/registers', params: { branchId: 'br-2' } });
      expect(getCalls[2]).toEqual({ url: '/api/finance/shifts', params: { branchId: 'br-2', status: 'Open' } });
      expect(getCalls[3]).toEqual({
        url: '/api/finance/branch-performance',
        params: { branchId: 'br-2', from: '2026-01-01', to: '2026-02-01' },
      });
    });

    it('invokes open, cash-movement, x-report, close, reconcile, and inter-branch transfer endpoints', async () => {
      const postCalls: string[] = [];
      apiClient.post = mock((url: string) => {
        postCalls.push(url);
        return mockResponse({ ok: true });
      }) as typeof apiClient.post;
      apiClient.get = mock(() => {
        return mockResponse({ shiftId: 's-1', isZReport: false });
      }) as typeof apiClient.get;

      await FinanceService.openShift({ registerId: 'reg-1', openingFloat: 1000000, currency: 'IRT' });
      await FinanceService.recordShiftCashMovement('s-1', {
        type: 'CashDrop',
        amount: 500000,
        currency: 'IRT',
        destinationAccountId: 'acc-safe',
      });
      const xReport = await FinanceService.getShiftXReport('s-1');
      await FinanceService.closeShift('s-1', { countedCash: 1500000, currency: 'IRT' });
      await FinanceService.reconcileShift('s-1');
      await FinanceService.createTransfer({
        sourceAccountId: 'acc-1',
        destinationAccountId: 'acc-2',
        amount: 2000000,
        currency: 'IRT',
      });

      expect(xReport.shiftId).toBe('s-1');
      expect(postCalls).toEqual([
        '/api/finance/shifts/open',
        '/api/finance/shifts/s-1/cash-movement',
        '/api/finance/shifts/s-1/close',
        '/api/finance/shifts/s-1/reconcile',
        '/api/finance/transfers',
      ]);
    });
  });

  describe('Order finance sync without hardcoded br-1 / ac-1 defaults', () => {
    it('does not inject br-1 or ac-1 when syncing payments or refunds', async () => {
      const payloads: Record<string, unknown>[] = [];
      apiClient.post = mock((_url: string, body: Record<string, unknown>) => {
        payloads.push(body);
        return mockResponse({ id: 'tx-1', ...body });
      }) as typeof apiClient.post;

      const order: Order = {
        id: 'ORD-100',
        customer: 'علی رضایی',
        items: [],
        total: 100000,
        status: 'pending',
        date: '2026-12-20T00:00:00Z',
        payments: [{ id: 'p-1', method: 'cash', amount: 100000 }],
      };

      await OrderService.syncPaymentsToFinance(order);
      await OrderService.syncRefundsToFinance(order.id, order.customer, {
        orderId: order.id,
        items: [],
        refunds: [{ id: 'r-1', method: 'cash', amount: 50000 }],
        totalRefund: 50000,
      });

      expect(payloads[0].branchId).toBe('');
      expect(payloads[0].accountId).toBe('');
      expect(payloads[1].branchId).toBe('');
      expect(payloads[1].accountId).toBe('');
    });
  });
});
