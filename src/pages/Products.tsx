import { Suspense, lazy, useState } from "react";
import { ProductList } from "@/components/products/ProductList";
import { ViewProductDialog } from "@/components/products/ViewProductDialog";
import { Product } from "@/types/product";
import { ProvisionedProductImportResult } from "@/types/product-import";
import { Button } from "@/components/ui/button";
import { Loader2, Package, Plus, Wand2 } from "lucide-react";

const CreateProductDialog = lazy(() =>
  import("@/components/products/CreateProductDialog").then((m) => ({
    default: m.CreateProductDialog,
  }))
);

const SmartProductImportDialog = lazy(() =>
  import("@/components/products/SmartProductImportDialog").then((m) => ({
    default: m.SmartProductImportDialog,
  }))
);

export default function Products() {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isSmartImportOpen, setIsSmartImportOpen] = useState(false);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
  const [importedDraft, setImportedDraft] = useState<ProvisionedProductImportResult | null>(null);
  const [importSessionKey, setImportSessionKey] = useState(0);

  function handleViewProduct(product: Product) {
    setSelectedProduct(product);
    setIsViewDialogOpen(true);
  }

  function handleOpenManualCreate() {
    setImportedDraft(null);
    setImportSessionKey((k) => k + 1);
    setIsCreateDialogOpen(true);
  }

  function handleImportReady(result: ProvisionedProductImportResult) {
    setImportedDraft(result);
    setImportSessionKey((k) => k + 1);
    setIsSmartImportOpen(false);
    setIsCreateDialogOpen(true);
  }

  function handleRequestSmartImportFromForm() {
    setIsCreateDialogOpen(false);
    setIsSmartImportOpen(true);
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
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            onClick={() => setIsSmartImportOpen(true)}
            className="gap-2 border-primary/40 bg-background/80 text-primary hover:bg-primary/10 shadow-sm"
          >
            <Wand2 className="h-4 w-4" />
            ثبت هوشمند با لینک
          </Button>
          <Button onClick={handleOpenManualCreate} className="gap-2 shadow-sm">
            <Plus className="h-4 w-4" />
            افزودن محصول جدید
          </Button>
        </div>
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

      {isSmartImportOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/40 backdrop-blur-[1px]">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          }
        >
          <SmartProductImportDialog
            open={isSmartImportOpen}
            onOpenChange={setIsSmartImportOpen}
            onImportReady={handleImportReady}
          />
        </Suspense>
      )}

      {isCreateDialogOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/40 backdrop-blur-[1px]">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          }
        >
          <CreateProductDialog
            open={isCreateDialogOpen}
            onOpenChange={setIsCreateDialogOpen}
            importedDraft={importedDraft}
            importSessionKey={importSessionKey}
            onRequestSmartImport={handleRequestSmartImportFromForm}
          />
        </Suspense>
      )}
    </div>
  );
}
