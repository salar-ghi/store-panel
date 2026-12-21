import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Wand2 } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import { ProductForm } from "./ProductForm";
import { ProductService } from "@/services/product-service";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CreateProductRequest } from "@/types/product";
import { ProvisionedProductImportResult } from "@/types/product-import";

interface CreateProductDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  importedDraft?: ProvisionedProductImportResult | null;
  importSessionKey?: number;
  onRequestSmartImport?: () => void;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function CreateProductDialog({
  open,
  onOpenChange,
  importedDraft,
  importSessionKey = 0,
  onRequestSmartImport,
}: CreateProductDialogProps) {
  const queryClient = useQueryClient();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef<boolean>(false);
  const idempotencyKeyRef = useRef<string>(open ? generateIdempotencyKey() : "");

  useEffect(() => {
    if (open && !idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey();
    }
    if (!open) {
      idempotencyKeyRef.current = "";
    }
  }, [open]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && isSubmittingRef.current) return;
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (data: CreateProductRequest) => {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const idempotencyKey = idempotencyKeyRef.current || generateIdempotencyKey();
      idempotencyKeyRef.current = idempotencyKey;
      await ProductService.create(data, { idempotencyKey });
      queryClient.invalidateQueries({ queryKey: ["products"] });
      toast({
        title: "موفقیت",
        description: "محصول با موفقیت ایجاد شد",
        variant: "default",
      });
      onOpenChange(false);
    } catch (error: unknown) {
      const apiMsg = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast({
        title: "خطا",
        description: apiMsg || "خطا در ایجاد محصول",
        variant: "destructive",
      });
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const formKey = importedDraft
    ? `import-${importSessionKey}-${importedDraft.metadata.sourceUrl}`
    : `manual-${importSessionKey}`;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        dir="rtl"
        className="sm:max-w-[920px] max-h-[92vh] overflow-hidden p-0 gap-0 bg-background"
      >
        <DialogHeader className="px-6 py-4 border-b bg-card">
          <div className="flex items-center justify-between gap-3 pl-6">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Plus className="h-4 w-4" />
              </div>
              <div className="text-right">
                <DialogTitle className="text-base font-semibold">ایجاد محصول جدید</DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  مراحل را به ترتیب تکمیل کنید یا با لینک محصول، تمام ۷ مرحله را هوشمند پر کنید.
                </DialogDescription>
              </div>
            </div>

            {onRequestSmartImport && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRequestSmartImport}
                className="hidden sm:inline-flex gap-1.5 border-primary/30 text-primary hover:bg-primary/10"
              >
                <Wand2 className="h-3.5 w-3.5" />
                تکمیل خودکار از لینک
              </Button>
            )}
          </div>
        </DialogHeader>
        <div className="overflow-y-auto max-h-[calc(92vh-72px)] px-6 py-5">
          <ProductForm
            key={formKey}
            onSubmit={handleSubmit}
            isSubmitting={isSubmitting}
            initialData={importedDraft?.initialData}
            importMetadata={importedDraft?.metadata}
            onOpenSmartImport={onRequestSmartImport}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
