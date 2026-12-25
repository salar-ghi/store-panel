import { useState, useEffect, useMemo, useCallback } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Product, ProductPagedResult } from "@/types/product";
import { Category } from "@/types/category";
import { Brand } from "@/types/brand";
import { ProductService } from "@/services/product-service";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Plus, Minus, Search, PackageX, Scale, Loader2 } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import { formatPrice, formatPersianNumber } from "@/lib/format";
import { CategoryTreePicker } from "./CategoryTreePicker";
import { BrandChips } from "./BrandChips";

interface ProductSelectorProps {
  categories: Category[];
  brands: Brand[];
  selectedProducts: Map<number, number>;
  onProductSelect: (productId: number, quantity: number, product?: Product) => void;
  onVisibleProductsChange?: (products: Product[]) => void;
  availableMap: Record<number, number>;
  scopeLabel?: string;
}

const SELECTOR_PAGE_SIZE = 20;
const ALL_PRODUCTS_KEY = ["products", "paged", "all"] as const;

export function ProductSelector({
  categories,
  brands,
  selectedProducts,
  onProductSelect,
  onVisibleProductsChange,
  availableMap,
  scopeLabel,
}: ProductSelectorProps) {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [brandIds, setBrandIds] = useState<number[]>([]);
  const debouncedSearch = useDebouncedValue(searchTerm, 300);

  const selectedBrandSlugs = useMemo(() => {
    if (brandIds.length === 0) return [];
    return brands
      .filter((b) => brandIds.includes(b.id))
      .map((b) => (b.name ?? "").trim().toLowerCase().replace(/\s+/g, "-"))
      .filter(Boolean);
  }, [brands, brandIds]);

  const clientMode = ProductService.pagingSupport === "client";
  const serverQuery = {
    page: 1,
    pageSize: SELECTOR_PAGE_SIZE,
    search: debouncedSearch,
    categoryId: categoryId ?? undefined,
    brands: selectedBrandSlugs.length > 0 ? selectedBrandSlugs : undefined,
  };

  const { data, isLoading, isFetching } = useQuery<ProductPagedResult>({
    queryKey: clientMode ? ALL_PRODUCTS_KEY : ["products", "selector", serverQuery],
    queryFn: ({ signal }) => ProductService.getPaged(clientMode ? {} : serverQuery, { signal }),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (data && !data.serverPaged) {
      queryClient.setQueryData(ALL_PRODUCTS_KEY, data);
    }
  }, [data, queryClient]);

  const serverPaged = data?.serverPaged ?? false;
  const rawProducts = useMemo(() => data?.items ?? [], [data]);

  // A product is "sellable" unless it's explicitly archived / discontinued.
  // We deliberately allow status="draft"/"available"="draft" here because the
  // backend often returns products in draft state that are still orderable.
  const isSellable = useCallback((p: Product) => {
    const status = (p.status as string | undefined)?.toLowerCase();
    if (status === "inactive" || status === "archived" || status === "deleted") return false;
    const availability = (p.availability as string | undefined)?.toLowerCase();
    if (availability === "discontinued" || availability === "archived") return false;
    return true;
  }, []);

  // Pre-compute count of visible products per category only when the full list is cached locally.
  const categoryCounts = useMemo(() => {
    if (serverPaged) return undefined;
    const map: Record<number, number> = {};
    for (const p of rawProducts) {
      if (!isSellable(p)) continue;
      map[p.categoryId] = (map[p.categoryId] ?? 0) + 1;
    }
    return map;
  }, [serverPaged, rawProducts, isSellable]);

  const filteredProducts = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    const list = rawProducts.filter((product) => {
      if (!isSellable(product)) return false;
      if (serverPaged) return true;
      const matchesSearch = !q || product.name.toLowerCase().includes(q);
      const matchesCategory = categoryId == null || product.categoryId === categoryId;
      const matchesBrand = brandIds.length === 0 || brandIds.includes(product.brandId);
      return matchesSearch && matchesCategory && matchesBrand;
    });
    return serverPaged ? list : list.slice(0, SELECTOR_PAGE_SIZE);
  }, [rawProducts, serverPaged, debouncedSearch, categoryId, brandIds, isSellable]);

  useEffect(() => {
    onVisibleProductsChange?.(filteredProducts);
  }, [filteredProducts, onVisibleProductsChange]);

  const handleQuantityChange = (product: Product, delta: number, isWeight: boolean) => {
    const currentQty = selectedProducts.get(product.id) || 0;
    const max = availableMap[product.id] ?? 0;
    const step = isWeight ? 0.5 : 1;
    let newQty = Math.max(0, +(currentQty + delta * step).toFixed(3));
    if (newQty > max) {
      newQty = max;
      toast.warning(`موجودی قابل فروش این محصول ${formatPersianNumber(max)} ${isWeight ? 'واحد وزن' : 'عدد'} است`);
    }
    onProductSelect(product.id, newQty, product);
  };

  const handleQuantityInput = (product: Product, value: string, isWeight: boolean) => {
    const max = availableMap[product.id] ?? 0;
    let n = Number(value);
    if (!isFinite(n) || n < 0) n = 0;
    if (!isWeight) n = Math.floor(n);
    if (n > max) {
      n = max;
      toast.warning(`موجودی قابل فروش این محصول ${formatPersianNumber(max)} ${isWeight ? 'واحد وزن' : 'عدد'} است`);
    }
    onProductSelect(product.id, n, product);
  };

  return (
    <div className="grid gap-3 lg:grid-cols-[260px_1fr]">
      {/* Left rail: category tree */}
      <div className="lg:max-h-[520px]">
        <CategoryTreePicker
          categories={categories}
          value={categoryId}
          onChange={(id) => {
            setCategoryId(id);
            setBrandIds([]);
          }}
          counts={categoryCounts}
        />
      </div>

      {/* Right: brand chips + search + product list */}
      <div className="space-y-3">
        <BrandChips
          brands={brands}
          filterCategoryId={categoryId}
          value={brandIds}
          onChange={setBrandIds}
        />

        <div className="relative">
          <Search className="absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="جستجوی محصول دارای موجودی..."
            className="pr-8 pl-8"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {isFetching && (
            <Loader2 className="absolute left-2.5 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />
          )}
        </div>

        {scopeLabel && (
          <div className="text-xs text-muted-foreground">
            موجودی نمایش‌داده‌شده مربوط به «{scopeLabel}» است. محصولات بدون موجودی هم برای اطلاع نمایش داده می‌شوند.
          </div>
        )}

        <ScrollArea dir="rtl" className="h-[360px] rounded-md border p-2">
          <div className="grid gap-2">
            {isLoading ? (
              <div className="flex h-[300px] flex-col items-center justify-center gap-2 text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin" />
                <p className="text-sm">در حال جستجوی محصولات...</p>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="flex h-[300px] flex-col items-center justify-center gap-2 text-muted-foreground">
                <PackageX className="h-8 w-8" />
                <p className="text-sm">محصولی با این فیلترها یافت نشد</p>
                <p className="text-xs">فیلتر دسته‌بندی یا برند را تغییر دهید</p>
              </div>
            ) : (
              filteredProducts.map((product) => {
                const quantity = selectedProducts.get(product.id) || 0;
                const available = availableMap[product.id] ?? 0;
                const lowStock = available > 0 && available <= 5;
                const isWeight =
                  product.salesUnit?.mode === 'weight' || product.salesUnit?.mode === 'both';
                const wUnit =
                  product.salesUnit?.weightUnit === 'gram' ? 'گرم' : 'کیلوگرم';
                const unitLabel = isWeight ? wUnit : 'عدد';
                return (
                  <div
                    key={product.id}
                    className={`flex items-center justify-between rounded-lg border p-3 transition-colors ${
                      quantity > 0 ? "border-primary bg-primary/5" : ""
                    }`}
                  >
                    <div className="flex-1 space-y-1">
                      <p className="font-medium flex items-center gap-1.5">
                        {product.name}
                        {isWeight && (
                          <Badge variant="outline" className="gap-1 text-[10px] border-primary/40 text-primary">
                            <Scale className="h-3 w-3" />
                            فروش وزنی
                          </Badge>
                        )}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="secondary" className="text-xs">
                          {product.categoryName}
                        </Badge>
                        <Badge variant="outline" className="text-xs">
                          {product.brandName}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={`text-xs ${
                            available === 0
                              ? "border-destructive/40 bg-destructive/10 text-destructive"
                              : lowStock
                              ? "border-warning/40 bg-warning/10 text-warning"
                              : "border-success/40 bg-success/10 text-success"
                          }`}
                        >
                          {available === 0
                            ? "بدون موجودی"
                            : `موجودی: ${formatPersianNumber(available)} ${unitLabel}`}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {formatPrice(
                          isWeight && product.salesUnit?.pricePerWeightUnit
                            ? product.salesUnit.pricePerWeightUnit
                            : (product.price ?? 0),
                        )}
                        {isWeight && <span className="text-xs"> / {unitLabel}</span>}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => handleQuantityChange(product, -1, isWeight)}
                        disabled={quantity === 0}
                      >
                        <Minus className="h-4 w-4" />
                      </Button>
                      {isWeight ? (
                        <Input
                          type="number"
                          min={0}
                          max={available}
                          step={0.1}
                          value={quantity || ''}
                          onChange={(e) => handleQuantityInput(product, e.target.value, true)}
                          className="h-8 w-20 text-center font-medium"
                        />
                      ) : (
                        <span className="w-10 text-center font-medium tabular-nums">
                          {formatPersianNumber(quantity)}
                        </span>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => handleQuantityChange(product, 1, isWeight)}
                        disabled={quantity >= available}
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </ScrollArea>
        {(data?.totalCount ?? 0) > filteredProducts.length && (
          <p className="text-[11px] text-muted-foreground">
            نمایش {formatPersianNumber(filteredProducts.length)} از {formatPersianNumber(data?.totalCount ?? 0)} محصول — برای یافتن سایر محصولات از جستجو یا فیلتر دسته‌بندی استفاده کنید.
          </p>
        )}
      </div>
    </div>
  );
}
