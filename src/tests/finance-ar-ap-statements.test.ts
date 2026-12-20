import { describe, it, expect, beforeEach, afterEach, mock } from 'bun:test';
import type { AxiosResponse } from 'axios';
import apiClient from '@/lib/api-client';
import { FinanceService, normalizeArApStatus } from '@/services/finance-service';
import { InventoryInputService } from '@/services/inventory-input-service';
import { computeOrderTotals } from '@/types/order';

const mockResponse = <T>(data: T) => Promise.resolve({ data } as AxiosResponse<T>);

describe('AR, AP, VAT/Shipping & Financial Statements', () => {
  let originalGet: typeof apiClient.get;
  let originalPost: typeof apiClient.post;

  beforeEach(() => {
    originalGet = apiClient.get;
    originalPost = apiClient.post;
  });

  afterEach(() => {
    apiClient.get = originalGet;
    apiClient.post = originalPost;
  });

  describe('normalizeArApStatus', () => {
    it('maps backend status strings, overdue dates, and zero balances accurately', () => {
      expect(normalizeArApStatus('Open', undefined, 500, 0)).toBe('open');
      expect(normalizeArApStatus('PartiallyPaid', undefined, 250, 250)).toBe('partial');
      expect(normalizeArApStatus('Open', '2020-01-01T00:00:00Z', 500, 0)).toBe('overdue');
      expect(normalizeArApStatus('Overdue', undefined, 500, 0)).toBe('overdue');
      expect(normalizeArApStatus('Open', '2020-01-01T00:00:00Z', 0, 500)).toBe('settled');
      expect(normalizeArApStatus('Settled', undefined, 0, 500)).toBe('settled');
    });
  });

  describe('FinanceService AR, AP & Statement methods', () => {
    it('calls receivables, payables, income-statement, and balance-sheet endpoints with normalized params', async () => {
      const getCalls: { url: string; params?: Record<string, unknown> }[] = [];
      apiClient.get = mock((url: string, config?: { params?: Record<string, unknown> }) => {
        getCalls.push({ url, params: config?.params });
        return mockResponse(url.includes('/reports/') ? {} : []);
      }) as typeof apiClient.get;

      await FinanceService.getReceivables({ branchId: 'all', status: 'overdue', customerId: 'cust-1' });
      await FinanceService.getPayables({ branchId: 'br-1', supplierId: 'sup-2', search: 'INV' });
      await FinanceService.getIncomeStatement({ branchId: 'br-1', from: '2026-01-01', to: '2026-02-01' });
      await FinanceService.getBalanceSheet({ branchId: 'br-1', asOf: '2026-02-01' });

      expect(getCalls[0]).toEqual({
        url: '/api/finance/receivables',
        params: { status: 'overdue', customerId: 'cust-1' },
      });
      expect(getCalls[1]).toEqual({
        url: '/api/finance/payables',
        params: { branchId: 'br-1', supplierId: 'sup-2', search: 'INV' },
      });
      expect(getCalls[2]).toEqual({
        url: '/api/finance/reports/income-statement',
        params: { branchId: 'br-1', from: '2026-01-01', to: '2026-02-01' },
      });
      expect(getCalls[3]).toEqual({
        url: '/api/finance/reports/balance-sheet',
        params: { branchId: 'br-1', asOf: '2026-02-01' },
      });
    });

    it('posts settleReceivable and payPayable payloads to the right endpoints', async () => {
      const postCalls: { url: string; body: unknown }[] = [];
      apiClient.post = mock((url: string, body: unknown) => {
        postCalls.push({ url, body });
        return mockResponse({ id: 'ok' });
      }) as typeof apiClient.post;

      const settlePayload = {
        amount: 300000,
        financeAccountId: 'acc-1',
        paymentMethod: 'bank_transfer' as const,
        note: 'واریز بانکی',
      };
      const payPayload = {
        amount: 750000,
        financeAccountId: 'acc-2',
        paymentMethod: 'card' as const,
        reference: 'REF-1',
      };

      await FinanceService.settleReceivable('ar-10', settlePayload);
      await FinanceService.payPayable('ap-20', payPayload);

      expect(postCalls).toEqual([
        { url: '/api/finance/receivables/ar-10/settle', body: settlePayload },
        { url: '/api/finance/payables/ap-20/pay', body: payPayload },
      ]);
    });
  });

  describe('computeOrderTotals (VAT & Shipping)', () => {
    it('computes taxable base after discount, VAT percentage, shipping, and final payable', () => {
      const result = computeOrderTotals({
        subtotal: 1_000_000,
        discountAmount: 100_000,
        vatRate: 9,
        shippingAmount: 50_000,
      });
      expect(result).toEqual({
        taxableBase: 900_000,
        vatRate: 9,
        vatAmount: 81_000,
        shippingAmount: 50_000,
        finalTotal: 1_031_000,
      });
    });

    it('clamps invalid values cleanly', () => {
      const result = computeOrderTotals({
        subtotal: 200_000,
        discountAmount: 500_000,
        vatRate: 150,
        shippingAmount: -100,
      });
      expect(result).toEqual({
        taxableBase: 0,
        vatRate: 100,
        vatAmount: 0,
        shippingAmount: 0,
        finalTotal: 0,
      });
    });
  });

  describe('InventoryInputService financial fields forwarding', () => {
    it('forwards paymentMode, financeAccountId, branchId, dueDate, and invoiceNumber', async () => {
      let capturedBody: unknown = null;
      apiClient.post = mock((_url: string, body: unknown) => {
        capturedBody = body;
        return mockResponse({ id: 1, ...(body as object) });
      }) as typeof apiClient.post;

      const payload = {
        productId: 12,
        sku: 'SKU-12',
        locationNote: 'انبار مرکزی',
        batchNumber: 'B-12-001',
        quantity: 10,
        costPrice: 50000,
        salePrice: 70000,
        currency: 'IRT',
        supplierId: 5,
        paymentMode: 'supplier_credit' as const,
        branchId: 'br-1',
        dueDate: '2027-01-15T00:00:00.000Z',
        invoiceNumber: 'INV-1405-099',
        receivedDate: '2026-12-20T00:00:00.000Z',
      };

      await InventoryInputService.create(payload);
      expect(capturedBody).toEqual(payload);
    });
  });
});
