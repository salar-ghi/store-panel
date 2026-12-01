import { useState } from "react";
import { CreateProductDialog } from "@/components/products/CreateProductDialog";
import { ProductList } from "@/components/products/ProductList";
import { ViewProductDialog } from "@/components/products/ViewProductDialog";
import { Product } from "@/types/product";
import { Button } from "@/components/ui/button";
import { Package, Plus } from "lucide-react";

export default function Products() {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);

  function handleViewProduct(product: Product) {
    setSelectedProduct(product);
    setIsViewDialogOpen(true);
  }

  return (
    <div className="space-y-6 py-2" dir="rtl">
      <div className="flex flex-col gap-4 rounded-2xl border border-border/70 bg-gradient-to-l from-primary/10 via-card to-card p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <Package className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">مدیریت محصولات</h1>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
              پایش موجودی، حاشیه سود، قیمت‌گذاری و فیلتر پیشرفته کاتالوگ فروشگاه
            </p>
          </div>
        </div>
        <Button onClick={() => setIsCreateDialogOpen(true)} className="gap-2 shadow-sm">
          <Plus className="h-4 w-4" />
          افزودن محصول جدید
        </Button>
      </div>

      <ProductList 
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onViewProduct={handleViewProduct}
      />

      {selectedProduct && (
        <ViewProductDialog
          open={isViewDialogOpen}
          onOpenChange={setIsViewDialogOpen}
          product={selectedProduct}
        />
      )}

      <CreateProductDialog 
        open={isCreateDialogOpen}
        onOpenChange={setIsCreateDialogOpen}
      />
    </div>
  );
}
