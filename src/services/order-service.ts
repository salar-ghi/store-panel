import apiClient from '@/lib/api-client';
import {
  CreateOrderRequest,
  CreateReturnRequest,
  Order,
  OrderChannel,
  OrderPagedQuery,
  OrderPagedResult,
} from '@/types/order';
import { FinanceService } from './finance-service';
import { Transaction } from '@/types/finance';

// Maps order payment method → finance transaction method.
function toFinanceMethod(method: string): Transaction['method'] {
  switch (method) {
    case 'cash':
      return 'cash';
    case 'card':
      return 'card';
    case 'bank_transfer':
      return 'bank_transfer';
    case 'online_gateway':
      return 'online_gateway';
    case 'wallet':
      return 'wallet';
    case 'cheque':
      return 'cheque';
    default:
      return 'cash';
  }
}

export type OrderPagingSupport = 'unknown' | 'server' | 'client';

function unwrapOrder(raw: unknown): Order {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if (
      obj.data &&
      typeof obj.data === 'object' &&
      !Array.isArray(obj.data) &&
      ('success' in obj || 'statusCode' in obj || 'message' in obj || 'timestamp' in obj || !('id' in obj))
    ) {
      return obj.data as Order;
    }
  }
  return raw as Order;
}

export function normalizeOrder(raw: Order): Order {
  if (!raw || typeof raw !== 'object') {
    return {
      id: '',
      customer: '',
      items: [],
      itemCount: 0,
      total: 0,
      status: 'pending',
      date: '',
    };
  }
  const items = Array.isArray(raw.items) ? raw.items : [];
  const itemCount =
    typeof raw.itemCount === 'number' && Number.isFinite(raw.itemCount)
      ? raw.itemCount
      : typeof raw.totalItems === 'number' && Number.isFinite(raw.totalItems)
        ? raw.totalItems
        : items.length;
  return {
    ...raw,
    customer: raw.customer ?? '',
    date: raw.date ?? raw.orderDate ?? '',
    items,
    itemCount,
  };
}

function extractOrderList(payload: unknown): Order[] {
  if (Array.isArray(payload)) return (payload as Order[]).map(normalizeOrder);
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const list = obj.items ?? obj.data ?? obj.result ?? obj.value;
    if (Array.isArray(list)) return (list as Order[]).map(normalizeOrder);
  }
  return [];
}

/** Builds clean query params for paged order listing, omitting empty/default filters. */
export function buildOrderQueryParams(query: OrderPagedQuery): Record<string, unknown> {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.max(1, query.pageSize ?? 20);
  const params: Record<string, unknown> = {
    page,
    pageIndex: page,
    pageSize,
  };
  const search = query.search?.trim();
  if (search) params.search = search;
  if (query.status && query.status !== 'all') params.status = query.status;
  if (query.channel && query.channel !== 'all') params.channel = query.channel;
  return params;
}

export const OrderService = {
  /**
   * Whether GET /api/Order/admin/orders honours paging params.
   * Flips to `client` the first time the backend returns a plain array so callers
   * can cache it once and paginate locally instead of re-fetching on every page change.
   */
  pagingSupport: 'unknown' as OrderPagingSupport,

  list: async (): Promise<Order[]> => {
    const res = await apiClient.get<unknown>('/api/Order/admin/orders');
    return extractOrderList(res.data);
  },

  listPaged: async (
    query: OrderPagedQuery = {},
    options?: { signal?: AbortSignal },
  ): Promise<OrderPagedResult> => {
    const params = buildOrderQueryParams(query);
    const page = params.page as number;
    const pageSize = params.pageSize as number;

    const res = await apiClient.get<unknown>('/api/Order/admin/orders', {
      params,
      signal: options?.signal,
    });
    const data = res.data;

    if (Array.isArray(data)) {
      OrderService.pagingSupport = 'client';
      const items = (data as Order[]).map(normalizeOrder);
      return {
        items,
        totalCount: items.length,
        pageIndex: 1,
        pageSize: items.length,
        totalPages: 1,
        serverPaged: false,
      };
    }

    OrderService.pagingSupport = 'server';
    const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    const items = extractOrderList(obj);
    const rawTotal = obj.totalCount ?? obj.total ?? obj.count;
    const totalCount = typeof rawTotal === 'number' ? rawTotal : items.length;
    const rawSize = obj.pageSize;
    const resolvedSize = typeof rawSize === 'number' && rawSize > 0 ? rawSize : pageSize;
    const rawPage = obj.page ?? obj.pageIndex;
    const rawCounts = obj.channelCounts;

    return {
      items,
      totalCount,
      pageIndex: typeof rawPage === 'number' && rawPage > 0 ? rawPage : page,
      pageSize: resolvedSize,
      totalPages:
        typeof obj.totalPages === 'number' && obj.totalPages > 0
          ? obj.totalPages
          : Math.max(1, Math.ceil(totalCount / resolvedSize)),
      channelCounts:
        rawCounts && typeof rawCounts === 'object'
          ? (rawCounts as Partial<Record<'all' | OrderChannel, number>>)
          : undefined,
      serverPaged: true,
    };
  },
  getById: async (id: string, options?: { signal?: AbortSignal }): Promise<Order> => {
    const res = await apiClient.get<unknown>(`/api/Order/admin/orders/${id}`, {
      signal: options?.signal,
    });
    return normalizeOrder(unwrapOrder(res.data));
  },
  create: async (
    payload: CreateOrderRequest,
    options?: { idempotencyKey?: string },
  ): Promise<Order> => {
    const config = options?.idempotencyKey
      ? { headers: { 'Idempotency-Key': options.idempotencyKey } }
      : undefined;
    const res = await apiClient.post<unknown>('/api/Order/admin/orders', payload, config);
    return normalizeOrder(unwrapOrder(res.data));
  },
  update: async (id: string, payload: Partial<CreateOrderRequest>): Promise<Order> => {
    const res = await apiClient.put<unknown>(`/api/Order/admin/orders/${id}`, payload);
    return normalizeOrder(unwrapOrder(res.data));
  },
  /** Lists all order returns. Accepts plain arrays or wrapped { items } responses. */
  listReturns: async (): Promise<any[]> => {
    try {
      const { data } = await apiClient.get<any>('/api/Order/admin/returns');
      if (Array.isArray(data)) return data;
      return data?.items ?? data?.data ?? [];
    } catch {
      return [];
    }
  },
  createReturn: async (payload: CreateReturnRequest): Promise<void> => {
    await apiClient.post(`/api/Order/admin/orders/${payload.orderId}/returns`, payload);
  },

  /**
   * Posts financial transactions that mirror an order's payment splits so the
   * finance / cashflow modules stay in sync. Credit splits are skipped because
   * no money has actually changed hands yet — they become receivables.
   */
  syncPaymentsToFinance: async (order: Order, branchId?: string, accountId?: string) => {
    if (!order.payments?.length) return;
    const resolvedBranchId = branchId ?? order.branchId ?? '';
    await Promise.all(
      order.payments
        .filter((p) => p.method !== 'credit')
        .map((split) =>
          FinanceService.createTransaction({
            type: 'sale',
            status: 'completed',
            amount: split.amount,
            currency: 'IRR',
            method: toFinanceMethod(split.method),
            accountId: accountId ?? (split as { financeAccountId?: string }).financeAccountId ?? '',
            branchId: resolvedBranchId,
            category: 'sales',
            reference: order.id,
            counterparty: order.customer,
            description: `پرداخت سفارش ${order.id} (${split.method})${
              split.gatewayTxnId ? ` - کد پیگیری: ${split.gatewayTxnId}` : ''
            }`,
            date: new Date().toISOString(),
          }),
        ),
    );
  },

  /** Posts refund transactions for the finance module on returns. */
  syncRefundsToFinance: async (
    orderId: string,
    customer: string,
    payload: CreateReturnRequest,
    branchId?: string,
    accountId?: string,
  ) => {
    await Promise.all(
      payload.refunds.map((split) =>
        FinanceService.createTransaction({
          type: 'refund',
          status: 'completed',
          amount: split.amount,
          currency: 'IRR',
          method: toFinanceMethod(split.method),
          accountId: accountId ?? (split as { financeAccountId?: string }).financeAccountId ?? '',
          branchId: branchId ?? '',
          category: 'returns',
          reference: orderId,
          counterparty: customer,
          description: `بازگشت وجه سفارش ${orderId} (${split.method})${
            split.gatewayTxnId ? ` - کد پیگیری: ${split.gatewayTxnId}` : ''
          }`,
          date: new Date().toISOString(),
        }),
      ),
    );
  },
};
