
import { useQuery } from "@tanstack/react-query";
import { Control, useWatch } from "react-hook-form";
import { useMemo } from "react";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RefreshCw } from "lucide-react";
import { CategoryService } from "@/services/category-service";
import { BrandService } from "@/services/brand-service";
import { SupplierService } from "@/services/supplier-service";
import { CategoryTreeSelect } from "@/components/categories/CategoryTreeSelect";

const REFERENCE_STALE_TIME_MS = 5 * 60_000;

interface SelectFieldsProps {
  control: Control<any>;
  initialBrandName?: string;
  initialSupplierName?: string;
}

export function SelectFields({
  control,
  initialBrandName,
  initialSupplierName,
}: SelectFieldsProps) {
  // Watch the categoryId and brandId fields to filter brands without hiding an active selection
  const selectedCategoryId = useWatch({
    control,
    name: "categoryId",
  });
  const selectedBrandId = useWatch({
    control,
    name: "brandId",
  });
  const selectedSupplierId = useWatch({
    control,
    name: "supplierId",
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: CategoryService.getAllCategories,
    staleTime: REFERENCE_STALE_TIME_MS,
    refetchOnMount: (query) => query.state.status !== "error",
  });

  const { data: allBrands = [] } = useQuery({
    queryKey: ["brands"],
    queryFn: BrandService.getAll,
    staleTime: REFERENCE_STALE_TIME_MS,
    refetchOnMount: (query) => query.state.status !== "error",
  });

  const {
    data: suppliers = [],
    isLoading: isLoadingSuppliers,
    isError: isSuppliersError,
    isFetching: isFetchingSuppliers,
    refetch: refetchSuppliers,
  } = useQuery({
    queryKey: ["suppliers"],
    queryFn: SupplierService.getAll,
    staleTime: REFERENCE_STALE_TIME_MS,
    refetchOnMount: (query) => query.state.status !== "error",
  });

  const hasSavedBrandFallback =
    Number(selectedBrandId) > 0 &&
    !allBrands.some((b) => Number(b.id) === Number(selectedBrandId));

  const hasSavedSupplierFallback =
    Number(selectedSupplierId) > 0 &&
    !suppliers.some((s) => Number(s.id) === Number(selectedSupplierId));

  // Filter brands based on selected category
  const filteredBrands = useMemo(() => {
    if (!selectedCategoryId) {
      return allBrands;
    }
    
    return allBrands.filter(brand => {
      if (selectedBrandId != null && Number(brand.id) === Number(selectedBrandId)) {
        return true;
      }
      // If brand has no categoryIds, show it for all categories
      if (!brand.categoryIds || brand.categoryIds.length === 0) {
        return true;
      }
      // Check if brand belongs to the selected category
      return brand.categoryIds.includes(Number(selectedCategoryId));
    });
  }, [allBrands, selectedCategoryId, selectedBrandId]);

  return (
    <div className="grid grid-cols-3 gap-4">
      <FormField
        control={control}
        name="categoryId"
        render={({ field }) => (
          <FormItem>
            <FormLabel>دسته‌بندی</FormLabel>
            <FormControl>
              <CategoryTreeSelect
                categories={categories}
                value={field.value?.toString()}
                onChange={(value) => field.onChange(Number(value))}
                placeholder="انتخاب دسته‌بندی"
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={control}
        name="brandId"
        render={({ field }) => (
          <FormItem>
            <FormLabel>برند</FormLabel>
            <Select
              onValueChange={(value) => field.onChange(Number(value))}
              value={field.value != null && Number(field.value) > 0 ? field.value.toString() : undefined}
            >
              <FormControl>
                <SelectTrigger>
                  <SelectValue placeholder="انتخاب برند" />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                {hasSavedBrandFallback && (
                  <SelectItem value={String(selectedBrandId)}>
                    {initialBrandName || `برند #${selectedBrandId}`}
                  </SelectItem>
                )}
                {filteredBrands.map((brand) => (
                  <SelectItem
                    key={brand.id}
                    value={brand.id.toString()}
                  >
                    {brand.name}
                  </SelectItem>
                ))}
                {!hasSavedBrandFallback && filteredBrands.length === 0 && (
                  <SelectItem value="no-brand" disabled>
                    {selectedCategoryId ? "برندی برای این دسته‌بندی موجود نیست" : "برندی موجود نیست"}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={control}
        name="supplierId"
        render={({ field }) => (
          <FormItem>
            <div className="flex items-center justify-between gap-2">
              <FormLabel>تامین‌کننده</FormLabel>
              {isSuppliersError && (
                <button
                  type="button"
                  onClick={() => refetchSuppliers()}
                  disabled={isFetchingSuppliers}
                  className="inline-flex items-center gap-1 text-[11px] text-destructive hover:underline"
                >
                  <RefreshCw className={isFetchingSuppliers ? "h-3 w-3 animate-spin" : "h-3 w-3"} />
                  تلاش مجدد
                </button>
              )}
            </div>
            <Select
              onValueChange={(value) => field.onChange(Number(value))}
              value={field.value != null && Number(field.value) > 0 ? field.value.toString() : undefined}
            >
              <FormControl>
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      isLoadingSuppliers
                        ? "در حال بارگذاری..."
                        : isSuppliersError
                        ? "خطا در دریافت تامین‌کنندگان"
                        : "انتخاب تامین‌کننده"
                    }
                  />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                {hasSavedSupplierFallback && (
                  <SelectItem value={String(selectedSupplierId)}>
                    {initialSupplierName || `تأمین‌کننده #${selectedSupplierId}`}
                  </SelectItem>
                )}
                {suppliers.map((supplier) => (
                  <SelectItem
                    key={supplier.id}
                    value={supplier.id.toString()}
                  >
                    {supplier.name || `تأمین‌کننده #${supplier.id}`}
                    {supplier.isApproved === false ? ' (در انتظار تایید)' : ''}
                  </SelectItem>
                ))}
                {!hasSavedSupplierFallback && suppliers.length === 0 && (
                  <SelectItem value="no-supplier" disabled>
                    {isLoadingSuppliers
                      ? "در حال بارگذاری تامین‌کنندگان..."
                      : isSuppliersError
                      ? "خطا در دریافت فهرست تامین‌کنندگان"
                      : "تامین‌کننده‌ای موجود نیست"}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
            {isSuppliersError && (
              <p className="text-[11px] text-destructive">
                دریافت لیست تامین‌کنندگان از سرور ناموفق بود.
              </p>
            )}
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}
