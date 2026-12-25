
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { ProductForm } from "./ProductForm";
import { ProductService, resolveReorderLimit } from "@/services/product-service";
import { AttributeService } from "@/services/attribute-service";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CreateProductRequest, Product, UpdateProductRequest } from "@/types/product";

interface EditProductDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: Product;
}

/** Merges detail over base product without overwriting valid fields with null/empty/zero placeholders. */
function mergeProduct(base: Product, detail?: Product): Product {
  if (!detail) return base;
  const merged: Product = { ...base };
  const preservePositiveKeys = new Set(["supplierId", "categoryId", "brandId", "reorderLevel"]);
  const preserveNonEmptyArrayKeys = new Set([
    "prices",
    "images",
    "tags",
    "variants",
    "attributes",
    "attributeValues",
    "contentBlocks",
  ]);
  for (const [key, value] of Object.entries(detail)) {
    if (value === null || value === undefined) continue;
    const baseVal = (base as unknown as Record<string, unknown>)[key];
    if (
      preservePositiveKeys.has(key) &&
      typeof value === "number" &&
      value <= 0 &&
      typeof baseVal === "number" &&
      baseVal > 0
    ) {
      continue;
    }
    if (
      preserveNonEmptyArrayKeys.has(key) &&
      Array.isArray(value) &&
      value.length === 0 &&
      Array.isArray(baseVal) &&
      baseVal.length > 0
    ) {
      continue;
    }
    (merged as unknown as Record<string, unknown>)[key] = value;
  }
  if (base.stock || detail.stock) {
    const baseStock = base.stock ?? { quantity: 0, reorderThreshold: 0, quantityUnit: "piece" as const };
    const detailStock = detail.stock;
    const nextStock = { ...baseStock };
    if (detailStock) {
      for (const [k, v] of Object.entries(detailStock)) {
        if (v === null || v === undefined || v === "") continue;
        if (
          (k === "spaceId" ||
            k === "zoneId" ||
            k === "shelfId" ||
            k === "warehouseId" ||
            k === "reorderThreshold") &&
          typeof v === "number" &&
          v <= 0 &&
          typeof (baseStock as unknown as Record<string, unknown>)[k] === "number" &&
          ((baseStock as unknown as Record<string, unknown>)[k] as number) > 0
        ) {
          continue;
        }
        (nextStock as unknown as Record<string, unknown>)[k] = v;
      }
    }
    nextStock.reorderThreshold = resolveReorderLimit(
      nextStock.reorderThreshold,
      merged.reorderLevel,
    );
    merged.stock = nextStock;
  }
  merged.reorderLevel = resolveReorderLimit(merged.stock?.reorderThreshold, merged.reorderLevel);
  return merged;
}

export function EditProductDialog({ open, onOpenChange, product: baseProduct }: EditProductDialogProps) {
  const queryClient = useQueryClient();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef<boolean>(false);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && isSubmittingRef.current) return;
    onOpenChange(nextOpen);
  };

  const { data: detail, isLoading, isError } = useQuery({
    queryKey: ["product-detail", baseProduct.id],
    queryFn: () => ProductService.getDetail(baseProduct.id),
    enabled: open && !!baseProduct.id,
  });

  const { data: fallbackAttributeValues } = useQuery({
    queryKey: ["product-attribute-values", baseProduct.id],
    queryFn: () => AttributeService.getProductAttributeValues(baseProduct.id),
    enabled:
      open &&
      !!detail &&
      (!detail.attributeValues || detail.attributeValues.length === 0),
    retry: false,
  });

  const product: Product = mergeProduct(baseProduct, detail);
  const resolvedAttributeValues =
    product.attributeValues && product.attributeValues.length > 0
      ? product.attributeValues
      : fallbackAttributeValues ?? [];

  const handleSubmit = async (data: CreateProductRequest) => {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const hasExpirationDate = Boolean(data.hasExpirationDate);
      const updateData: UpdateProductRequest = {
        ...data,
        hasExpirationDate,
        prices: data.prices?.map((price) => ({
          ...price,
          expiryDate: hasExpirationDate ? (price.expiryDate || null) : null,
        })),
        status: data.status,
        availability: data.availability,
      };
      await ProductService.update(product.id, updateData);
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["product-detail", product.id] });
      queryClient.invalidateQueries({ queryKey: ["product-attribute-values", product.id] });
      toast({
        title: "موفقیت",
        description: "محصول با موفقیت بروزرسانی شد",
        variant: "default",
      });
      onOpenChange(false);
    } catch (error: any) {
      toast({
        title: "خطا",
        description: error.response?.data?.message || "خطا در بروزرسانی محصول",
        variant: "destructive",
      });
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const resolvedReorder = resolveReorderLimit(
    product.stock?.reorderThreshold,
    product.reorderLevel,
  );
  const hasSavedExpiry = Boolean(product.prices?.some((p) => Boolean(p.expiryDate)));

  // Convert Product to initialData format
  const initialData: Partial<CreateProductRequest> = {
    name: product.name,
    description: product.description,
    categoryId: product.categoryId,
    brandId: product.brandId,
    supplierId: product.supplierId,
    images: product.images || [],
    coverImage: product.coverImage,
    tags: product.tags || [],
    location: product.location,
    reorderLevel: resolvedReorder,
    status: product.status,
    availability: product.availability,
    dimensions: product.dimensions,
    stock: product.stock
      ? {
          ...product.stock,
          reorderThreshold: resolveReorderLimit(product.stock.reorderThreshold, resolvedReorder),
        }
      : resolvedReorder > 0
      ? {
          quantity: product.stockQuantity ?? 0,
          reorderThreshold: resolvedReorder,
          quantityUnit: "piece",
        }
      : undefined,
    prices: product.prices || [],
    attributes: product.attributes || [],
    variants: product.variants || [],
    pricingStrategy: product.pricingStrategy,
    hasExpirationDate: Boolean(product.hasExpirationDate) || hasSavedExpiry,
    salesUnit: product.salesUnit,
    attributeValues: resolvedAttributeValues,
    contentBlocks: product.contentBlocks || [],
  };

  const formKey = detail ? `detail-${product.id}` : `base-${product.id}`;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[850px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>ویرایش محصول</DialogTitle>
          <DialogDescription>
            اطلاعات محصول را ویرایش کنید.
          </DialogDescription>
        </DialogHeader>
        {isError && (
          <Alert variant="destructive" dir="rtl">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              دریافت جزئیات کامل محصول از سرور با خطا مواجه شد؛ ممکن است برخی فیلدها (انبار، سری‌ها یا ویژگی‌ها) ناقص باشند.
            </AlertDescription>
          </Alert>
        )}
        {isLoading && !detail ? (
          <div className="py-12 text-center text-muted-foreground">در حال بارگذاری اطلاعات محصول...</div>
        ) : (
          <ProductForm
            key={formKey}
            onSubmit={handleSubmit}
            isSubmitting={isSubmitting}
            initialData={initialData}
            initialNames={{
              brandName: product.brandName,
              supplierName: product.supplierName,
              spaceName: product.stock?.spaceName,
              zoneName: product.stock?.zoneName,
              shelfCode: product.stock?.shelfCode,
            }}
            isEditMode={true}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
