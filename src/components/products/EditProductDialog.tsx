
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/use-toast";
import { ProductForm } from "./ProductForm";
import { ProductService } from "@/services/product-service";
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

export function EditProductDialog({ open, onOpenChange, product: baseProduct }: EditProductDialogProps) {
  const queryClient = useQueryClient();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef<boolean>(false);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && isSubmittingRef.current) return;
    onOpenChange(nextOpen);
  };

  const { data: detail, isLoading } = useQuery({
    queryKey: ["product-detail", baseProduct.id],
    queryFn: () => ProductService.getDetail(baseProduct.id),
    enabled: open && !!baseProduct.id,
  });

  const product: Product = detail ? { ...baseProduct, ...detail } : baseProduct;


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
    reorderLevel: product.reorderLevel,
    status: product.status,
    availability: product.availability,
    dimensions: product.dimensions,
    stock: product.stock,
    prices: product.prices || [],
    attributes: product.attributes || [],
    variants: product.variants || [],
    pricingStrategy: product.pricingStrategy,
    hasExpirationDate:
      product.hasExpirationDate ??
      product.prices?.some((p) => Boolean(p.expiryDate)) ??
      false,
    salesUnit: product.salesUnit,
    attributeValues: product.attributeValues || [],
    contentBlocks: product.contentBlocks || [],
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[850px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>ویرایش محصول</DialogTitle>
          <DialogDescription>
            اطلاعات محصول را ویرایش کنید.
          </DialogDescription>
        </DialogHeader>
        {isLoading && !detail ? (
          <div className="py-12 text-center text-muted-foreground">در حال بارگذاری اطلاعات محصول...</div>
        ) : (
          <ProductForm
            key={detail ? `detail-${product.id}` : `base-${product.id}`}
            onSubmit={handleSubmit}
            isSubmitting={isSubmitting}
            initialData={initialData}
            isEditMode={true}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
