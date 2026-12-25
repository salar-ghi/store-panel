import { useEffect, useMemo } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTablePagination } from "@/components/ui/data-table-pagination";
import { X, Link2, Loader2, LayoutGrid, LayoutList } from "lucide-react";
import { toast } from "sonner";
import { ProductService } from "@/services/product-service";
import { CategoryService } from "@/services/category-service";
import { AttributeService } from "@/services/attribute-service";
import { Product, ProductFocusFilter, ProductPagedQuery, ProductPagedResult } from "@/types/product";
import { SearchBar } from "./SearchBar";
import { ProductTable } from "./ProductTable";
import { EmptyProductList } from "./EmptyProductList";
import { FacetSidebar } from "./FacetSidebar";
import { ProductInsights } from "./ProductInsights";
import { formatPersianNumber } from "@/lib/format";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { computeCatalogHealth } from "@/lib/dashboard-insights";
import {
  FacetState,
  countActive,
  descendantIds,
  emptyFacetState,
  getStockHealth,
  matches,
  parseFacetState,
  serializeFacetState,
  sortProducts,
} from "@/lib/product-facets";
import { cn } from "@/lib/utils";

const DEFAULT_PAGE_SIZE = 20;
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
const ALL_PRODUCTS_KEY = ["products", "paged", "all"] as const;
const VALID_FOCUSES = new Set<ProductFocusFilter>([
  "all",
  "low_stock",
  "out_of_stock",
  "active",
  "inactive",
]);

const FOCUS_LABELS: Record<ProductFocusFilter, string> = {
  all: "همه محصولات",
  low_stock: "رو به اتمام",
  out_of_stock: "ناموجود",
  active: "فعال",
  inactive: "غیرفعال",
};

interface ProductListProps {
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  onViewProduct: (product: Product) => void;
}

function matchesFocus(product: Product, focus: ProductFocusFilter): boolean {
  switch (focus) {
    case "low_stock":
      return getStockHealth(product) === "low";
    case "out_of_stock":
      return getStockHealth(product) === "out";
    case "active":
      return product.status === "active";
    case "inactive":
      return product.status === "inactive";
    default:
      return true;
  }
}

export function ProductList({ onViewProduct }: ProductListProps) {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const state = useMemo(() => parseFacetState(searchParams), [searchParams]);

  const rawFocus = searchParams.get("focus") as ProductFocusFilter | null;
  const focus: ProductFocusFilter =
    rawFocus && VALID_FOCUSES.has(rawFocus) ? rawFocus : "all";
  const viewMode: "table" | "grid" =
    searchParams.get("view") === "grid" ? "grid" : "table";

  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const sizeParam = Number(searchParams.get("size"));
  const pageSize = PAGE_SIZE_OPTIONS.includes(sizeParam) ? sizeParam : DEFAULT_PAGE_SIZE;

  const writeParams = (
    s: FacetState,
    nextPage: number,
    nextSize: number,
    nextFocus: ProductFocusFilter = focus,
    nextView: "table" | "grid" = viewMode
  ) => {
    const sp = serializeFacetState(s);
    if (nextPage > 1) sp.set("page", String(nextPage));
    if (nextSize !== DEFAULT_PAGE_SIZE) sp.set("size", String(nextSize));
    if (nextFocus !== "all") sp.set("focus", nextFocus);
    if (nextView !== "table") sp.set("view", nextView);
    setSearchParams(sp, { replace: true });
  };
  // Any filter change returns to the first page.
  const update = (s: FacetState) => writeParams(s, 1, pageSize, focus, viewMode);
  const setFocus = (nextFocus: ProductFocusFilter) =>
    writeParams(state, 1, pageSize, nextFocus, viewMode);
  const setViewMode = (nextView: "table" | "grid") =>
    writeParams(state, page, pageSize, focus, nextView);

  const debouncedQ = useDebouncedValue(state.q, 350);

  const effectiveSort =
    (focus === "low_stock" || focus === "out_of_stock") && state.sort === "name_asc"
      ? "stock_asc"
      : state.sort;

  const serverQuery: ProductPagedQuery = {
    page,
    pageSize,
    search: debouncedQ,
    categoryId: state.category,
    sortBy: effectiveSort,
    brands: state.brands,
    inStock: state.inStock,
    minPrice: state.priceMin,
    maxPrice: state.priceMax,
    status: focus === "active" || focus === "inactive" ? focus : undefined,
    stockHealth:
      focus === "low_stock" ? "low" : focus === "out_of_stock" ? "out" : undefined,
  };

  // Once the backend is known to return the whole catalog, fetch it once and page locally.
  const clientMode = ProductService.pagingSupport === "client";
  const { data, isLoading, isFetching, error, refetch } = useQuery<ProductPagedResult>({
    queryKey: clientMode ? ALL_PRODUCTS_KEY : ["products", "paged", serverQuery],
    queryFn: ({ signal }) => ProductService.getPaged(clientMode ? {} : serverQuery, { signal }),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (data && !data.serverPaged) queryClient.setQueryData(ALL_PRODUCTS_KEY, data);
  }, [data, queryClient]);

  const serverPaged = data?.serverPaged ?? false;
  const pool = useMemo(() => data?.items ?? [], [data]);
  const healthCounts = useMemo(() => computeCatalogHealth(pool), [pool]);

  const { data: categories = [] } = useQuery({ queryKey: ["categories"], queryFn: CategoryService.getAllCategories });
  const { data: attrs = [], isFetching: attrsLoading } = useQuery({
    queryKey: ["category-facets", state.category, categories.length],
    queryFn: () => AttributeService.resolveCategoryAttributes(state.category!, categories),
    enabled: !!state.category && categories.length > 0,
  });
  const activeAttrs = useMemo(() => (state.category ? attrs : []), [state.category, attrs]);
  const catIds = useMemo(() => (state.category ? descendantIds(state.category, categories) : null), [state.category, categories]);

  const results = (() => {
    if (serverPaged) {
      // Server already applied search, category, brand, price, stock, focus and sort.
      // Only refine by the facets it does not know about.
      const refine: FacetState = {
        ...emptyFacetState(),
        attrs: state.attrs,
        ranges: state.ranges,
        express: state.express,
        ratingMin: state.ratingMin,
      };
      return pool.filter((p) => matches(p, refine, activeAttrs, null));
    }
    return sortProducts(
      pool.filter(
        (p) =>
          matchesFocus(p, focus) &&
          matches(p, { ...state, q: debouncedQ }, activeAttrs, catIds)
      ),
      effectiveSort
    );
  })();

  const totalCount = serverPaged ? data?.totalCount ?? 0 : results.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageItems = serverPaged
    ? results
    : results.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const chips: { label: string; clear: () => void }[] = [];
  if (focus !== "all") {
    chips.push({
      label: `تمرکز: ${FOCUS_LABELS[focus]}`,
      clear: () => setFocus("all"),
    });
  }
  state.brands.forEach((b) => chips.push({ label: `برند: ${pool.find((p) => (p.brandName ?? "").trim().toLowerCase().replace(/\s+/g, "-") === b)?.brandName ?? b}`, clear: () => update({ ...state, brands: state.brands.filter((x) => x !== b) }) }));
  if (state.priceMin !== undefined || state.priceMax !== undefined) chips.push({ label: `قیمت: ${formatPersianNumber(state.priceMin ?? 0)} تا ${state.priceMax !== undefined ? formatPersianNumber(state.priceMax) : "∞"}`, clear: () => update({ ...state, priceMin: undefined, priceMax: undefined }) });
  if (state.inStock) chips.push({ label: "فقط موجود", clear: () => update({ ...state, inStock: false }) });
  if (state.express) chips.push({ label: "ارسال سریع", clear: () => update({ ...state, express: false }) });
  if (state.ratingMin) chips.push({ label: `امتیاز ${formatPersianNumber(state.ratingMin)}+`, clear: () => update({ ...state, ratingMin: undefined }) });
  for (const a of activeAttrs) {
    const code = a.attributeDefinition.code;
    (state.attrs[code] ?? []).forEach((v) => {
      const opt = a.attributeDefinition.options?.find((o) => String(o.id) === v);
      const label = opt ? opt.label || opt.value : v === "true" ? "بله" : v === "false" ? "خیر" : v;
      chips.push({ label: `${a.attributeDefinition.name}: ${label}`, clear: () => update({ ...state, attrs: { ...state.attrs, [code]: state.attrs[code].filter((x) => x !== v) } }) });
    });
    const r = state.ranges[code];
    if (r && (r[0] !== undefined || r[1] !== undefined)) {
      chips.push({ label: `${a.attributeDefinition.name}: ${r[0] ?? "…"}–${r[1] ?? "…"}`, clear: () => { const nr = { ...state.ranges }; delete nr[code]; update({ ...state, ranges: nr }); } });
    }
  }

  const hasFilters = countActive(state) > 0 || focus !== "all";
  const reset = () =>
    writeParams({ ...emptyFacetState(), q: state.q, category: state.category }, 1, pageSize, "all", viewMode);

  if (error && !data) {
    return (
      <div className="flex h-[50vh] items-center justify-center text-center">
        <div>
          <p className="text-lg font-medium text-destructive">خطا در بارگیری محصولات</p>
          <p className="mt-2 text-muted-foreground">لطفا اتصال به سرور را بررسی کنید</p>
          <Button className="mt-4" onClick={() => refetch()}>تلاش مجدد</Button>
        </div>
      </div>
    );
  }

  const focusTabs: { key: ProductFocusFilter; label: string; count?: number; tone?: string }[] = [
    { key: "all", label: "همه محصولات" },
    { key: "low_stock", label: "رو به اتمام", count: healthCounts.lowStockCount, tone: "text-warning" },
    { key: "out_of_stock", label: "ناموجود", count: healthCounts.outOfStockCount, tone: "text-destructive" },
    { key: "active", label: "فعال" },
    { key: "inactive", label: "غیرفعال" },
  ];

  return (
    <div className="space-y-4">
      <ProductInsights
        products={pool}
        totalCount={serverPaged ? data?.totalCount ?? 0 : pool.length}
        scope={serverPaged ? "page" : "catalog"}
        activeFocus={focus}
        isLoading={isLoading}
        onShowLowStock={() => setFocus(focus === "low_stock" ? "all" : "low_stock")}
        onShowOutOfStock={() => setFocus(focus === "out_of_stock" ? "all" : "out_of_stock")}
      />

      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <div className="lg:sticky lg:top-4 lg:self-start">
          <FacetSidebar
            products={pool}
            categories={categories}
            attrs={activeAttrs}
            catIds={catIds}
            state={state}
            onChange={update}
            onReset={reset}
            attrsLoading={attrsLoading}
            countsScope={serverPaged ? "page" : "all"}
          />
        </div>

        <div className="min-w-0 space-y-3">
          {/* Operational Focus Tabs + View Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-card p-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {focusTabs.map((tab) => {
                const active = focus === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFocus(tab.key)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
                      active
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    )}
                  >
                    <span>{tab.label}</span>
                    {tab.count !== undefined && tab.count > 0 && (
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
                          active
                            ? "bg-white/20 text-primary-foreground"
                            : cn("bg-muted", tab.tone)
                        )}
                      >
                        {formatPersianNumber(tab.count)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-muted/60 p-0.5">
              <Button
                type="button"
                variant={viewMode === "table" ? "secondary" : "ghost"}
                size="icon"
                className="h-7 w-7"
                onClick={() => setViewMode("table")}
                aria-label="نمای جدول"
                title="نمای جدول"
              >
                <LayoutList className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant={viewMode === "grid" ? "secondary" : "ghost"}
                size="icon"
                className="h-7 w-7"
                onClick={() => setViewMode("grid")}
                aria-label="نمای کارتی"
                title="نمای کارتی"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex-1"><SearchBar value={state.q} onChange={(q) => update({ ...state, q })} /></div>
            <Select value={state.sort} onValueChange={(sort) => update({ ...state, sort })}>
              <SelectTrigger className="h-9 w-40 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="name_asc">نام (الف-ی)</SelectItem>
                <SelectItem value="name_desc">نام (ی-الف)</SelectItem>
                <SelectItem value="price_asc">ارزان‌ترین</SelectItem>
                <SelectItem value="price_desc">گران‌ترین</SelectItem>
                <SelectItem value="stock_asc">کمترین موجودی</SelectItem>
                <SelectItem value="stock_desc">بیشترین موجودی</SelectItem>
                <SelectItem value="rating_desc">بالاترین امتیاز</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" className="h-9 gap-1 text-xs" onClick={() => { navigator.clipboard?.writeText(window.location.href); toast.success("لینک فیلترها کپی شد"); }}>
              <Link2 className="h-3.5 w-3.5" /> اشتراک
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span>{formatPersianNumber(totalCount)} محصول</span>
            {isFetching && !isLoading && <Loader2 className="h-3 w-3 animate-spin" aria-label="در حال به‌روزرسانی" />}
            {chips.map((c, i) => (
              <Badge key={i} variant="secondary" className="gap-1 font-normal">
                {c.label}
                <button onClick={c.clear} aria-label="حذف فیلتر"><X className="h-3 w-3" /></button>
              </Badge>
            ))}
            {hasFilters && <button onClick={reset} className="text-primary hover:underline">پاک‌کردن همه</button>}
          </div>

          {isLoading ? (
            <div className="space-y-2 rounded-xl border bg-card p-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="h-11 w-11 rounded-lg" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-2/5" />
                    <Skeleton className="h-3 w-1/4" />
                  </div>
                  <Skeleton className="h-6 w-20" />
                </div>
              ))}
            </div>
          ) : pageItems.length === 0 ? (
            <EmptyProductList searchQuery={state.q} hasFilters={hasFilters} onResetFilters={reset} />
          ) : (
            <ProductTable products={pageItems} viewMode={viewMode} onViewProduct={onViewProduct} />
          )}

          {totalCount > 0 && (
            <DataTablePagination
              pageIndex={currentPage}
              pageSize={pageSize}
              totalCount={totalCount}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageChange={(p) => writeParams(state, p, pageSize)}
              onPageSizeChange={(size) => writeParams(state, 1, size)}
              isLoading={isFetching}
            />
          )}
        </div>
      </div>
    </div>
  );
}
