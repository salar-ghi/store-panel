import apiClient from '@/lib/api-client';
import {
  CreateProductRequest,
  DimensionUnit,
  Product,
  ProductAvailability,
  ProductPagedQuery,
  ProductPagedResult,
  ProductPrice,
  ProductStatus,
  QuantityUnit,
  UpdateProductRequest,
  WeightUnit,
} from '@/types/product';

export type ProductPagingSupport = 'unknown' | 'server' | 'client';

const VALID_AVAILABILITY = new Set<ProductAvailability>([
  'available',
  'unavailable',
  'discontinued',
  'draft',
  'out_of_stock',
]);
const VALID_QTY_UNITS = new Set<QuantityUnit>([
  'piece', 'box', 'pack', 'carton', 'dozen', 'pair', 'set', 'liter', 'milliliter',
]);
const VALID_DIM_UNITS = new Set<DimensionUnit>(['cm', 'm', 'mm', 'inch', 'ft']);
const VALID_WEIGHT_UNITS = new Set<WeightUnit>(['gram', 'kilogram', 'mithqal', 'ounce', 'pound']);
const VALID_TIERS = new Set<ProductPrice['pricingTier']>(['retail', 'wholesale', 'discount', 'premium']);

function toOptionalNum(val: unknown): number | undefined {
  if (val === null || val === undefined || val === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

function normalizeStatus(raw: Record<string, unknown>): ProductStatus {
  const s = raw.status ?? raw.Status;
  if (typeof s === 'string') {
    const lower = s.trim().toLowerCase();
    if (lower === 'active' || lower === 'published' || lower === 'enabled' || lower === '1' || lower === 'true') {
      return 'active';
    }
    if (lower === 'inactive' || lower === 'unpublished' || lower === 'disabled' || lower === 'archived' || lower === '0' || lower === 'false') {
      return 'inactive';
    }
  } else if (typeof s === 'number') {
    return s === 1 ? 'active' : 'inactive';
  } else if (typeof s === 'boolean') {
    return s ? 'active' : 'inactive';
  }

  const boolFlag = raw.isActive ?? raw.IsActive ?? raw.isPublished ?? raw.IsPublished;
  if (typeof boolFlag === 'boolean') {
    return boolFlag ? 'active' : 'inactive';
  }

  return 'inactive';
}

function normalizeAvailability(raw: Record<string, unknown>): ProductAvailability {
  const val = raw.availability ?? raw.Availability;
  if (typeof val === 'string') {
    const key = val
      .trim()
      .replace(/([a-z])([A-Z])/g, '$1_$2')
      .replace(/[\s-]+/g, '_')
      .toLowerCase();
    if (VALID_AVAILABILITY.has(key as ProductAvailability)) return key as ProductAvailability;
    if (key === 'instock' || key === 'in_stock') return 'available';
    if (key === 'outofstock') return 'out_of_stock';
  }
  return 'available';
}

/** Normalizes backend product payloads (case differences, nulls, nested nav objects, legacy fields). */
export function normalizeProduct(rawInput: Product): Product {
  if (!rawInput || typeof rawInput !== 'object') return rawInput;
  const r = rawInput as unknown as Record<string, unknown>;

  const nestedSupplier = r.supplier as Record<string, unknown> | undefined;
  const nestedCategory = r.category as Record<string, unknown> | undefined;
  const nestedBrand = r.brand as Record<string, unknown> | undefined;

  const rawStock = (r.stock ?? r.Stock) as Record<string, unknown> | null | undefined;
  const nestedSpace = rawStock?.space as Record<string, unknown> | undefined;
  const nestedZone = rawStock?.zone as Record<string, unknown> | undefined;
  const nestedShelf = rawStock?.shelf as Record<string, unknown> | undefined;

  const rawReorderLevel = toOptionalNum(r.reorderLevel ?? r.ReorderLevel);
  const rawThreshold = toOptionalNum(rawStock?.reorderThreshold ?? rawStock?.ReorderThreshold);
  const resolvedReorder = rawThreshold ?? rawReorderLevel ?? 0;

  const rawQtyUnit = String(rawStock?.quantityUnit ?? rawStock?.QuantityUnit ?? 'piece').trim().toLowerCase();
  const stock = rawStock
    ? {
        quantity: toOptionalNum(rawStock.quantity ?? rawStock.Quantity) ?? toOptionalNum(r.stockQuantity) ?? 0,
        reorderThreshold: resolvedReorder,
        spaceId: toOptionalNum(rawStock.spaceId ?? rawStock.SpaceId ?? rawStock.warehouseId ?? rawStock.WarehouseId),
        spaceName:
          (rawStock.spaceName as string | undefined) ??
          (nestedSpace?.name as string | undefined) ??
          (rawStock.warehouseName as string | undefined) ??
          undefined,
        zoneId: toOptionalNum(rawStock.zoneId ?? rawStock.ZoneId),
        zoneName:
          (rawStock.zoneName as string | undefined) ??
          (nestedZone?.name as string | undefined) ??
          undefined,
        shelfId: toOptionalNum(rawStock.shelfId ?? rawStock.ShelfId),
        shelfCode:
          (rawStock.shelfCode as string | undefined) ??
          (nestedShelf?.code as string | undefined) ??
          undefined,
        warehouseId: toOptionalNum(rawStock.warehouseId ?? rawStock.WarehouseId),
        warehouseName: (rawStock.warehouseName as string | undefined) ?? undefined,
        location: (rawStock.location as string | undefined) ?? undefined,
        quantityUnit: VALID_QTY_UNITS.has(rawQtyUnit as QuantityUnit)
          ? (rawQtyUnit as QuantityUnit)
          : 'piece',
      }
    : undefined;

  const rawDims = (r.dimensions ?? r.Dimensions) as Record<string, unknown> | null | undefined;
  const rawDimUnit = String(rawDims?.dimensionUnit ?? 'cm').trim().toLowerCase();
  const rawWeightUnit = String(rawDims?.weightUnit ?? 'gram').trim().toLowerCase();
  const dimensions = rawDims
    ? {
        length: toOptionalNum(rawDims.length) ?? 0,
        width: toOptionalNum(rawDims.width) ?? 0,
        height: toOptionalNum(rawDims.height) ?? 0,
        weight: toOptionalNum(rawDims.weight) ?? 0,
        dimensionUnit: VALID_DIM_UNITS.has(rawDimUnit as DimensionUnit)
          ? (rawDimUnit as DimensionUnit)
          : 'cm',
        weightUnit: VALID_WEIGHT_UNITS.has(rawWeightUnit as WeightUnit)
          ? (rawWeightUnit as WeightUnit)
          : 'gram',
      }
    : undefined;

  const rawPrices = Array.isArray(r.prices) ? (r.prices as Record<string, unknown>[]) : undefined;
  const prices = rawPrices?.map((p) => {
    const tier = String(p.pricingTier ?? 'retail').trim().toLowerCase();
    return {
      id: toOptionalNum(p.id),
      batchNumber: typeof p.batchNumber === 'string' ? p.batchNumber : '',
      amount: toOptionalNum(p.amount) ?? 0,
      costPrice: toOptionalNum(p.costPrice) ?? 0,
      currency: typeof p.currency === 'string' && p.currency.trim() ? p.currency : 'IRT',
      pricingTier: VALID_TIERS.has(tier as ProductPrice['pricingTier'])
        ? (tier as ProductPrice['pricingTier'])
        : 'retail',
      effectiveDate: typeof p.effectiveDate === 'string' ? p.effectiveDate : '',
      expiryDate: typeof p.expiryDate === 'string' ? p.expiryDate : null,
      quantity: toOptionalNum(p.quantity) ?? 0,
      soldQuantity: toOptionalNum(p.soldQuantity) ?? 0,
      notes: typeof p.notes === 'string' ? p.notes : '',
    };
  });

  const hasExpRaw = r.hasExpirationDate ?? r.HasExpirationDate;
  const hasExpirationDate =
    typeof hasExpRaw === 'boolean' ? hasExpRaw : undefined;

  const supplierId = toOptionalNum(r.supplierId ?? r.SupplierId ?? nestedSupplier?.id) ?? rawInput.supplierId;
  const categoryId = toOptionalNum(r.categoryId ?? r.CategoryId ?? nestedCategory?.id) ?? rawInput.categoryId;
  const brandId = toOptionalNum(r.brandId ?? r.BrandId ?? nestedBrand?.id) ?? rawInput.brandId;

  return {
    ...rawInput,
    description: typeof r.description === 'string' ? r.description : '',
    categoryId,
    brandId,
    supplierId,
    categoryName:
      (typeof r.categoryName === 'string' && r.categoryName) ||
      (typeof nestedCategory?.name === 'string' ? nestedCategory.name : undefined),
    brandName:
      (typeof r.brandName === 'string' && r.brandName) ||
      (typeof nestedBrand?.name === 'string' ? nestedBrand.name : undefined),
    supplierName:
      (typeof r.supplierName === 'string' && r.supplierName) ||
      (typeof nestedSupplier?.name === 'string' ? nestedSupplier.name : undefined) ||
      (typeof nestedSupplier?.companyName === 'string' ? nestedSupplier.companyName : undefined),
    location: typeof r.location === 'string' ? r.location : '',
    reorderLevel: rawReorderLevel ?? rawThreshold,
    status: normalizeStatus(r),
    availability: normalizeAvailability(r),
    dimensions,
    stock,
    prices,
    hasExpirationDate,
    images: Array.isArray(r.images) ? (r.images as string[]).filter(Boolean) : undefined,
    tags: Array.isArray(r.tags) ? (r.tags as string[]).filter(Boolean) : undefined,
    attributes: Array.isArray(r.attributes)
      ? (r.attributes as { key?: string; value?: string }[])
          .filter((a) => a && typeof a.key === 'string' && a.key.trim() && typeof a.value === 'string' && a.value.trim())
          .map((a) => ({ key: a.key!.trim(), value: a.value!.trim() }))
      : undefined,
    variants: Array.isArray(r.variants) ? rawInput.variants : undefined,
    attributeValues: Array.isArray(r.attributeValues) ? rawInput.attributeValues : undefined,
    contentBlocks: Array.isArray(r.contentBlocks) ? rawInput.contentBlocks : undefined,
  };
}

function extractList(payload: unknown): Product[] {
  if (Array.isArray(payload)) return (payload as Product[]).map(normalizeProduct);
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const list = obj.items ?? obj.data ?? obj.result ?? obj.value;
    if (Array.isArray(list)) return (list as Product[]).map(normalizeProduct);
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
  static async getPaged(
    query: ProductPagedQuery = {},
    options?: { signal?: AbortSignal },
  ): Promise<ProductPagedResult> {
    const params = buildProductQueryParams(query);
    const page = params.page as number;
    const pageSize = params.pageSize as number;

    const response = await apiClient.get<unknown>('/api/Product/products', {
      params,
      signal: options?.signal,
    });
    const data = response.data;

    if (Array.isArray(data)) {
      ProductService.pagingSupport = 'client';
      const items = (data as Product[]).map(normalizeProduct);
      return {
        items,
        totalCount: items.length,
        pageIndex: 1,
        pageSize: items.length,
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
    return normalizeProduct(response.data);
  }

  /** Full product detail (prices, stock, variants, attribute values, ...). */
  static async getDetail(id: number): Promise<Product> {
    const response = await apiClient.get<Product>(`/api/Product/products/${id}/detail`);
    return normalizeProduct(response.data);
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
