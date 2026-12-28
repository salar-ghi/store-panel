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

/** Prefers a positive value when the counterpart is missing or 0 (avoids `0 ?? 15 === 0`). */
export function resolveReorderLimit(
  reorderThreshold?: number | null,
  reorderLevel?: number | null,
): number {
  const t = typeof reorderThreshold === 'number' && Number.isFinite(reorderThreshold) ? reorderThreshold : undefined;
  const l = typeof reorderLevel === 'number' && Number.isFinite(reorderLevel) ? reorderLevel : undefined;
  if (t != null && t > 0) return t;
  if (l != null && l > 0) return l;
  return t ?? l ?? 0;
}

/** Normalizes ISO date/datetime strings to `YYYY-MM-DD`, filtering out C# sentinel dates (<1900). */
export function normalizeDateOnly(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const year = Number(match[1]);
    if (year < 1900) return null;
    return `${match[1]}-${match[2]}-${match[3]}`;
  }
  const parsed = Date.parse(trimmed);
  if (isNaN(parsed)) return null;
  const d = new Date(parsed);
  if (d.getFullYear() < 1900) return null;
  return formatDateOnly(d);
}

/** Parses `YYYY-MM-DD` or ISO strings as local Date without UTC off-by-one shift. */
export function parseDateOnly(raw?: string | null): Date | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (y < 1900) return undefined;
    return new Date(y, m - 1, d);
  }
  const normalized = normalizeDateOnly(trimmed);
  if (!normalized) return undefined;
  return parseDateOnly(normalized);
}

/** Formats a Date as local `YYYY-MM-DD` without UTC off-by-one shift. */
export function formatDateOnly(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function unwrapObject(raw: unknown): Product {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if (
      obj.data &&
      typeof obj.data === 'object' &&
      !Array.isArray(obj.data) &&
      ('success' in obj || 'statusCode' in obj || 'message' in obj || 'timestamp' in obj)
    ) {
      return obj.data as Product;
    }
  }
  return raw as Product;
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

  const rawStock = (r.stock ?? r.Stock ?? r.inventory ?? r.Inventory ?? r.productStock ?? r.ProductStock) as Record<string, unknown> | null | undefined;
  const nestedSpace = (rawStock?.space ?? rawStock?.Space ?? r.space ?? r.Space) as Record<string, unknown> | undefined;
  const nestedZone = (rawStock?.zone ?? rawStock?.Zone ?? r.zone ?? r.Zone) as Record<string, unknown> | undefined;
  const nestedShelf = (rawStock?.shelf ?? rawStock?.Shelf ?? r.shelf ?? r.Shelf) as Record<string, unknown> | undefined;

  const rawReorderLevel = toOptionalNum(
    r.reorderLevel ??
      r.ReorderLevel ??
      r.reorderPoint ??
      r.ReorderPoint ??
      r.reorderLimit ??
      r.ReorderLimit ??
      r.minStockLevel ??
      r.MinStockLevel ??
      r.lowStockThreshold ??
      r.LowStockThreshold,
  );
  const rawThreshold = toOptionalNum(
    rawStock?.reorderThreshold ??
      rawStock?.ReorderThreshold ??
      rawStock?.reorderLevel ??
      rawStock?.ReorderLevel ??
      rawStock?.minQuantity ??
      rawStock?.MinQuantity ??
      rawStock?.minStock ??
      rawStock?.MinStock,
  );
  const resolvedReorder = resolveReorderLimit(rawThreshold, rawReorderLevel);

  const fallbackSpaceId = toOptionalNum(
    rawStock?.spaceId ??
      rawStock?.SpaceId ??
      rawStock?.storageSpaceId ??
      rawStock?.StorageSpaceId ??
      rawStock?.warehouseId ??
      rawStock?.WarehouseId ??
      r.spaceId ??
      r.SpaceId ??
      r.storageSpaceId ??
      r.StorageSpaceId ??
      r.warehouseId ??
      r.WarehouseId ??
      nestedSpace?.id ??
      nestedSpace?.Id,
  );
  const fallbackZoneId = toOptionalNum(
    rawStock?.zoneId ?? rawStock?.ZoneId ?? r.zoneId ?? r.ZoneId ?? nestedZone?.id ?? nestedZone?.Id,
  );
  const fallbackShelfId = toOptionalNum(
    rawStock?.shelfId ?? rawStock?.ShelfId ?? r.shelfId ?? r.ShelfId ?? nestedShelf?.id ?? nestedShelf?.Id,
  );
  const rawQtyUnit = String(
    rawStock?.quantityUnit ?? rawStock?.QuantityUnit ?? r.quantityUnit ?? r.QuantityUnit ?? 'piece',
  ).trim().toLowerCase();
  const hasAnyStockData =
    Boolean(rawStock) ||
    fallbackSpaceId != null ||
    fallbackZoneId != null ||
    fallbackShelfId != null ||
    rawReorderLevel != null ||
    toOptionalNum(r.stockQuantity ?? r.StockQuantity) != null;

  const stock = hasAnyStockData
    ? {
        quantity:
          toOptionalNum(rawStock?.quantity ?? rawStock?.Quantity) ??
          toOptionalNum(r.stockQuantity ?? r.StockQuantity) ??
          0,
        reorderThreshold: resolvedReorder,
        spaceId: fallbackSpaceId && fallbackSpaceId > 0 ? fallbackSpaceId : undefined,
        spaceName:
          (rawStock?.spaceName as string | undefined) ??
          (rawStock?.SpaceName as string | undefined) ??
          (nestedSpace?.name as string | undefined) ??
          (nestedSpace?.Name as string | undefined) ??
          (rawStock?.warehouseName as string | undefined) ??
          (r.spaceName as string | undefined) ??
          undefined,
        zoneId: fallbackZoneId && fallbackZoneId > 0 ? fallbackZoneId : undefined,
        zoneName:
          (rawStock?.zoneName as string | undefined) ??
          (rawStock?.ZoneName as string | undefined) ??
          (nestedZone?.name as string | undefined) ??
          (nestedZone?.Name as string | undefined) ??
          (r.zoneName as string | undefined) ??
          undefined,
        shelfId: fallbackShelfId && fallbackShelfId > 0 ? fallbackShelfId : undefined,
        shelfCode:
          (rawStock?.shelfCode as string | undefined) ??
          (rawStock?.ShelfCode as string | undefined) ??
          (nestedShelf?.code as string | undefined) ??
          (nestedShelf?.Code as string | undefined) ??
          (r.shelfCode as string | undefined) ??
          undefined,
        warehouseId: toOptionalNum(
          rawStock?.warehouseId ?? rawStock?.WarehouseId ?? r.warehouseId ?? r.WarehouseId,
        ),
        warehouseName: (rawStock?.warehouseName as string | undefined) ?? undefined,
        location: (rawStock?.location as string | undefined) ?? (r.location as string | undefined) ?? undefined,
        quantityUnit: VALID_QTY_UNITS.has(rawQtyUnit as QuantityUnit)
          ? (rawQtyUnit as QuantityUnit)
          : 'piece',
      }
    : undefined;

  const rawDims = (r.dimensions ?? r.Dimensions) as Record<string, unknown> | null | undefined;
  const rawDimUnit = String(rawDims?.dimensionUnit ?? rawDims?.DimensionUnit ?? 'cm').trim().toLowerCase();
  const rawWeightUnit = String(rawDims?.weightUnit ?? rawDims?.WeightUnit ?? 'gram').trim().toLowerCase();
  const dimensions = rawDims
    ? {
        length: toOptionalNum(rawDims.length ?? rawDims.Length) ?? 0,
        width: toOptionalNum(rawDims.width ?? rawDims.Width) ?? 0,
        height: toOptionalNum(rawDims.height ?? rawDims.Height) ?? 0,
        weight: toOptionalNum(rawDims.weight ?? rawDims.Weight) ?? 0,
        dimensionUnit: VALID_DIM_UNITS.has(rawDimUnit as DimensionUnit)
          ? (rawDimUnit as DimensionUnit)
          : 'cm',
        weightUnit: VALID_WEIGHT_UNITS.has(rawWeightUnit as WeightUnit)
          ? (rawWeightUnit as WeightUnit)
          : 'gram',
      }
    : undefined;

  const rawPricesCandidate =
    r.prices ??
    r.Prices ??
    r.productPrices ??
    r.ProductPrices ??
    r.priceBatches ??
    r.PriceBatches ??
    r.batches ??
    r.Batches;
  const rawPrices = Array.isArray(rawPricesCandidate)
    ? (rawPricesCandidate as Record<string, unknown>[])
    : undefined;
  const prices = rawPrices?.map((p) => {
    const tier = String(p.pricingTier ?? p.PricingTier ?? 'retail').trim().toLowerCase();
    const rawCurrency = p.currency ?? p.Currency;
    const rawBatch = p.batchNumber ?? p.BatchNumber;
    const rawNotes = p.notes ?? p.Notes;
    return {
      id: toOptionalNum(p.id ?? p.Id),
      batchNumber: typeof rawBatch === 'string' ? rawBatch : '',
      amount: toOptionalNum(p.amount ?? p.Amount) ?? 0,
      costPrice: toOptionalNum(p.costPrice ?? p.CostPrice) ?? 0,
      currency: typeof rawCurrency === 'string' && rawCurrency.trim() ? rawCurrency.trim() : 'IRT',
      pricingTier: VALID_TIERS.has(tier as ProductPrice['pricingTier'])
        ? (tier as ProductPrice['pricingTier'])
        : 'retail',
      effectiveDate: normalizeDateOnly(p.effectiveDate ?? p.EffectiveDate) ?? '',
      expiryDate: normalizeDateOnly(
        p.expiryDate ??
          p.ExpiryDate ??
          p.expirationDate ??
          p.ExpirationDate ??
          p.exitDate ??
          p.ExitDate,
      ),
      quantity: toOptionalNum(p.quantity ?? p.Quantity) ?? 0,
      soldQuantity: toOptionalNum(p.soldQuantity ?? p.SoldQuantity) ?? 0,
      notes: typeof rawNotes === 'string' ? rawNotes : '',
    };
  });

  const hasExpRaw = r.hasExpirationDate ?? r.HasExpirationDate;
  const hasAnyValidExpiry = Boolean(prices?.some((p) => Boolean(p.expiryDate)));
  const hasExpirationDate =
    typeof hasExpRaw === 'boolean'
      ? hasExpRaw || hasAnyValidExpiry
      : hasAnyValidExpiry
      ? true
      : undefined;

  const rawStrategy = String(r.pricingStrategy ?? r.PricingStrategy ?? '').trim().toLowerCase();
  const pricingStrategy: Product['pricingStrategy'] =
    rawStrategy === 'fifo' || rawStrategy === 'latest' || rawStrategy === 'average'
      ? rawStrategy
      : undefined;

  const rawSalesUnit = (r.salesUnit ?? r.SalesUnit) as Record<string, unknown> | null | undefined;
  const rawSalesMode = String(rawSalesUnit?.mode ?? rawSalesUnit?.Mode ?? '').trim().toLowerCase();
  const rawSalesWeightUnit = String(rawSalesUnit?.weightUnit ?? rawSalesUnit?.WeightUnit ?? '').trim().toLowerCase();
  const salesUnit: Product['salesUnit'] = rawSalesUnit
    ? {
        mode: rawSalesMode === 'weight' || rawSalesMode === 'both' ? rawSalesMode : 'piece',
        weightUnit: VALID_WEIGHT_UNITS.has(rawSalesWeightUnit as WeightUnit)
          ? (rawSalesWeightUnit as WeightUnit)
          : undefined,
        pricePerWeightUnit: toOptionalNum(rawSalesUnit.pricePerWeightUnit ?? rawSalesUnit.PricePerWeightUnit),
        packWeight: toOptionalNum(rawSalesUnit.packWeight ?? rawSalesUnit.PackWeight),
        packLabel:
          typeof (rawSalesUnit.packLabel ?? rawSalesUnit.PackLabel) === 'string'
            ? String(rawSalesUnit.packLabel ?? rawSalesUnit.PackLabel)
            : undefined,
      }
    : undefined;

  const supplierId = toOptionalNum(r.supplierId ?? r.SupplierId ?? nestedSupplier?.id ?? nestedSupplier?.Id) ?? rawInput.supplierId;
  const categoryId = toOptionalNum(r.categoryId ?? r.CategoryId ?? nestedCategory?.id ?? nestedCategory?.Id) ?? rawInput.categoryId;
  const brandId = toOptionalNum(r.brandId ?? r.BrandId ?? nestedBrand?.id ?? nestedBrand?.Id) ?? rawInput.brandId;

  const rawWarrantyName = r.warrantyName ?? r.WarrantyName;
  const warrantyName =
    typeof rawWarrantyName === 'string' && rawWarrantyName.trim()
      ? rawWarrantyName.trim()
      : rawWarrantyName === null
        ? null
        : undefined;

  const rawWarrantyMonths = toOptionalNum(
    r.warrantyDurationMonths ?? r.WarrantyDurationMonths,
  );
  const warrantyDurationMonths =
    rawWarrantyMonths != null && Number.isFinite(rawWarrantyMonths) && rawWarrantyMonths >= 0
      ? Math.trunc(rawWarrantyMonths)
      : r.warrantyDurationMonths === null || r.WarrantyDurationMonths === null
        ? null
        : undefined;

  const rawWarrantyLabel = r.warrantyLabel ?? r.WarrantyLabel;
  const warrantyLabel =
    typeof rawWarrantyLabel === 'string' && rawWarrantyLabel.trim()
      ? rawWarrantyLabel.trim()
      : rawWarrantyLabel === null
        ? null
        : undefined;

  return {
    ...rawInput,
    description: typeof (r.description ?? r.Description) === 'string' ? String(r.description ?? r.Description) : '',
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
    reorderLevel: resolvedReorder,
    status: normalizeStatus(r),
    availability: normalizeAvailability(r),
    dimensions,
    stock,
    prices,
    pricingStrategy: pricingStrategy ?? rawInput.pricingStrategy,
    salesUnit: salesUnit ?? rawInput.salesUnit,
    hasExpirationDate,
    images: Array.isArray(r.images) ? (r.images as string[]).filter(Boolean) : undefined,
    tags: Array.isArray(r.tags) ? (r.tags as string[]).filter(Boolean) : undefined,
    attributes: Array.isArray(r.attributes)
      ? (r.attributes as { key?: string; value?: string }[])
          .filter((a) => a && typeof a.key === 'string' && a.key.trim() && typeof a.value === 'string' && a.value.trim())
          .map((a) => ({ key: a.key!.trim(), value: a.value!.trim() }))
      : undefined,
    variants: Array.isArray(r.variants ?? r.Variants) ? ((r.variants ?? r.Variants) as Product['variants']) : undefined,
    attributeValues: Array.isArray(r.attributeValues ?? r.AttributeValues)
      ? ((r.attributeValues ?? r.AttributeValues) as Product['attributeValues'])
      : undefined,
    contentBlocks: Array.isArray(r.contentBlocks ?? r.ContentBlocks)
      ? ((r.contentBlocks ?? r.ContentBlocks) as Product['contentBlocks'])
      : undefined,
    ...(warrantyName !== undefined ? { warrantyName } : {}),
    ...(warrantyDurationMonths !== undefined ? { warrantyDurationMonths } : {}),
    ...(warrantyLabel !== undefined ? { warrantyLabel } : {}),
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
    const response = await apiClient.get<unknown>(`/api/Product/products/${id}`);
    return normalizeProduct(unwrapObject(response.data));
  }

  /** Storefront product detail (public/cached, excludes admin-only fields). */
  static async getDetail(id: number): Promise<Product> {
    const response = await apiClient.get<unknown>(`/api/Product/products/${id}/detail`);
    return normalizeProduct(unwrapObject(response.data));
  }

  /** Full uncached admin product detail (supplier, batches/expiry, stock location, reorderLevel, attributeValues, variants). */
  static async getAdminDetail(id: number): Promise<Product> {
    const response = await apiClient.get<unknown>(`/api/Product/products/${id}/admin-detail`);
    return normalizeProduct(unwrapObject(response.data));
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
