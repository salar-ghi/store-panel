import apiClient from '@/lib/api-client';
import {
  CreateProductRequest,
  Product,
  ProductPagedQuery,
  ProductPagedResult,
  UpdateProductRequest,
} from '@/types/product';

export type ProductPagingSupport = 'unknown' | 'server' | 'client';

function extractList(payload: unknown): Product[] {
  if (Array.isArray(payload)) return payload as Product[];
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const list = obj.items ?? obj.data ?? obj.result ?? obj.value;
    if (Array.isArray(list)) return list as Product[];
  }
  return [];
}

/** Builds query params, omitting empty values so the URL stays clean and cacheable. */
export function buildProductQueryParams(query: ProductPagedQuery): Record<string, unknown> {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.max(1, query.pageSize ?? 20);
  const params: Record<string, unknown> = {
    page,
    // `pageIndex` mirrors the convention used by the other paged admin endpoints.
    pageIndex: page,
    pageSize,
  };
  const search = query.search?.trim();
  if (search) params.search = search;
  if (query.categoryId != null) params.categoryId = query.categoryId;
  if (query.sortBy) params.sortBy = query.sortBy;
  if (query.brands?.length) params.brands = query.brands.join(',');
  if (query.inStock) params.inStock = true;
  if (query.minPrice != null) params.minPrice = query.minPrice;
  if (query.maxPrice != null) params.maxPrice = query.maxPrice;
  if (query.status) params.status = query.status;
  if (query.stockHealth) params.stockHealth = query.stockHealth;
  return params;
}

export class ProductService {
  /**
   * Whether GET /api/Product/products honours paging params.
   * Starts as `unknown`; flips to `client` the first time the backend returns a plain array,
   * so callers can stop re-requesting the full catalog for every page change.
   */
  static pagingSupport: ProductPagingSupport = 'unknown';

  static async getAll(): Promise<Product[]> {
    const response = await apiClient.get<unknown>('/api/Product/products');
    return extractList(response.data);
  }

  /**
   * Fetches one page of products: GET /api/Product/products?page=&pageSize=&search=&categoryId=...
   *
   * - Paged backend (`{ items, totalCount, ... }`): returns that page with `serverPaged: true`.
   * - Legacy backend (plain array): returns the full list with `serverPaged: false`; the caller
   *   filters and slices it locally until the backend adds paging.
   */
  static async getPaged(query: ProductPagedQuery = {}): Promise<ProductPagedResult> {
    const params = buildProductQueryParams(query);
    const page = params.page as number;
    const pageSize = params.pageSize as number;

    const response = await apiClient.get<unknown>('/api/Product/products', { params });
    const data = response.data;

    if (Array.isArray(data)) {
      ProductService.pagingSupport = 'client';
      return {
        items: data as Product[],
        totalCount: data.length,
        pageIndex: 1,
        pageSize: data.length,
        totalPages: 1,
        serverPaged: false,
      };
    }

    ProductService.pagingSupport = 'server';
    const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    const items = extractList(obj);
    const rawTotal = obj.totalCount ?? obj.total ?? obj.count;
    const totalCount = typeof rawTotal === 'number' ? rawTotal : items.length;
    const rawSize = obj.pageSize;
    const resolvedSize = typeof rawSize === 'number' && rawSize > 0 ? rawSize : pageSize;
    const rawPage = obj.page ?? obj.pageIndex;

    return {
      items,
      totalCount,
      pageIndex: typeof rawPage === 'number' && rawPage > 0 ? rawPage : page,
      pageSize: resolvedSize,
      totalPages:
        typeof obj.totalPages === 'number' && obj.totalPages > 0
          ? obj.totalPages
          : Math.max(1, Math.ceil(totalCount / resolvedSize)),
      serverPaged: true,
    };
  }

  static async getById(id: number): Promise<Product> {
    const response = await apiClient.get<Product>(`/api/Product/products/${id}`);
    return response.data;
  }

  /** Full product detail (prices, stock, variants, attribute values, ...). */
  static async getDetail(id: number): Promise<Product> {
    const response = await apiClient.get<Product>(`/api/Product/products/${id}/detail`);
    return response.data;
  }

  static async create(
    data: CreateProductRequest,
    options?: { idempotencyKey?: string },
  ): Promise<Product> {
    const config = options?.idempotencyKey
      ? { headers: { 'Idempotency-Key': options.idempotencyKey } }
      : undefined;
    const response = await apiClient.post<Product>('/api/Product/products', data, config);
    return response.data;
  }

  static async update(id: number, data: UpdateProductRequest): Promise<Product> {
    const response = await apiClient.put<Product>(`/api/Product/products/${id}`, data);
    return response.data;
  }

  static async delete(id: number): Promise<void> {
    await apiClient.delete(`/api/Product/products/${id}`);
  }

  static async getLowStockProducts(): Promise<Product[]> {
    const response = await apiClient.get<Product[]>('/products/low-stock');
    return response.data;
  }

  static async bulkUpdateStock(updates: { id: number; quantity: number }[]): Promise<void> {
    await apiClient.post('/products/stock/bulk-update', { updates });
  }

  static async transferStock(data: {
    productId: number;
    fromLocation: string;
    toLocation: string;
    quantity: number;
  }): Promise<void> {
    await apiClient.post('/products/stock/transfer', data);
  }

  static async adjustStock(data: {
    productId: number;
    quantity: number;
    reason: string;
    location?: string;
  }): Promise<void> {
    await apiClient.post('/products/stock/adjust', data);
  }
}
