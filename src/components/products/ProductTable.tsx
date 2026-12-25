import { Suspense, lazy, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Eye,
  Loader2,
  Package,
  Pencil,
  Star,
  Trash2,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ProductService } from "@/services/product-service";
import { Product } from "@/types/product";
import { getProductPrice, getProductStock } from "@/data/ordersData";
import { getProductMargin, getProductRating, getStockHealth, isExpress } from "@/lib/product-facets";
import { getImageUrl } from "@/lib/image-upload";
import { formatPersianNumber, formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
const EditProductDialog = lazy(() =>
  import("./EditProductDialog").then((m) => ({ default: m.EditProductDialog }))
);

interface ProductTableProps {
  products: Product[];
  viewMode?: "table" | "grid";
  onViewProduct: (product: Product) => void;
}

const stockBadgeMap = {
  out: {
    label: "ناموجود",
    dot: "bg-destructive",
    pill: "bg-destructive/10 text-destructive border-destructive/25",
  },
  low: {
    label: "رو به اتمام",
    dot: "bg-warning",
    pill: "bg-warning/15 text-warning border-warning/30",
  },
  ok: {
    label: "موجود",
    dot: "bg-success",
    pill: "bg-success/10 text-success border-success/25",
  },
} as const;

export function ProductTable({
  products,
  viewMode = "table",
  onViewProduct,
}: ProductTableProps) {
  const queryClient = useQueryClient();
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);

  const deleteMutation = useMutation({
    mutationFn: ProductService.delete,
    onSuccess: (_data, deletedId) => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.removeQueries({ queryKey: ["product-admin-detail", deletedId] });
      queryClient.removeQueries({ queryKey: ["product-detail", deletedId] });
      toast.success("محصول با موفقیت حذف شد");
      setDeletingProduct(null);
    },
    onError: (error: unknown) => {
      const msg =
        (error as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "خطا در حذف محصول";
      toast.error(msg);
      setDeletingProduct(null);
    },
  });

  if (products.length === 0) {
    return (
      <div className="flex h-[50vh] items-center justify-center rounded-xl border border-dashed">
        <div className="text-center">
          <h3 className="text-lg font-medium">محصولی یافت نشد</h3>
          <p className="text-sm text-muted-foreground">
            فیلترهای خود را تنظیم کنید
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      {viewMode === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((product) => {
            const price = getProductPrice(product);
            const stock = getProductStock(product);
            const health = getStockHealth(product);
            const margin = getProductMargin(product);
            const thumb = getImageUrl(product.coverImage || product.images?.[0]);
            const stockMeta = stockBadgeMap[health];

            return (
              <Card
                key={product.id}
                onClick={() => onViewProduct(product)}
                className="group cursor-pointer overflow-hidden border-border/70 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted/50">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={product.name}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = "/placeholder.svg";
                        }}
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <Package className="h-10 w-10 text-muted-foreground/40" />
                      </div>
                    )}

                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                      <Badge
                        variant={product.status === "active" ? "default" : "secondary"}
                        className="text-[10px] shadow-sm"
                      >
                        {product.status === "active" ? "فعال" : "غیرفعال"}
                      </Badge>
                    </div>

                    <div className="absolute top-2.5 left-2.5">
                      <Badge
                        variant="outline"
                        className={cn(
                          "bg-background/90 backdrop-blur-sm text-[10px] shadow-sm",
                          stockMeta.pill
                        )}
                      >
                        {health === "out"
                          ? "ناموجود"
                          : `${formatPersianNumber(stock)} عدد • ${stockMeta.label}`}
                      </Badge>
                    </div>
                  </div>

                  <div className="p-4 space-y-2">
                    <div className="text-[11px] text-muted-foreground truncate">
                      {[product.categoryName, product.brandName].filter(Boolean).join(" • ") || "بدون دسته‌بندی"}
                    </div>
                    <h3 className="font-semibold text-sm leading-snug line-clamp-1 group-hover:text-primary transition-colors">
                      {product.name}
                    </h3>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-base font-bold tabular-nums text-foreground">
                        {price > 0 ? formatPrice(price) : "قیمت ثبت‌نشده"}
                      </span>
                      {margin !== null && (
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] tabular-nums",
                            margin >= 20
                              ? "bg-success/10 text-success border-success/25"
                              : margin < 10
                              ? "bg-warning/15 text-warning border-warning/30"
                              : "bg-muted text-muted-foreground"
                          )}
                        >
                          حاشیه {formatPersianNumber(Math.round(margin))}٪
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>

                <div
                  className="flex items-center justify-between border-t border-border/60 bg-muted/20 px-3 py-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1 px-2 text-xs"
                    onClick={() => onViewProduct(product)}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    جزئیات
                  </Button>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 hover:text-primary"
                      onClick={() => setEditingProduct(product)}
                      aria-label="ویرایش محصول"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-destructive"
                      onClick={() => setDeletingProduct(product)}
                      aria-label="حذف محصول"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-sm">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="text-right">محصول</TableHead>
                <TableHead className="text-right">قیمت و حاشیه سود</TableHead>
                <TableHead className="text-right">وضعیت موجودی</TableHead>
                <TableHead className="text-right">انتشار</TableHead>
                <TableHead className="text-left">عملیات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.map((product) => {
                const price = getProductPrice(product);
                const stock = getProductStock(product);
                const health = getStockHealth(product);
                const margin = getProductMargin(product);
                const rating = getProductRating(product);
                const express = isExpress(product);
                const thumb = getImageUrl(product.coverImage || product.images?.[0]);
                const stockMeta = stockBadgeMap[health];

                return (
                  <TableRow
                    key={product.id}
                    onClick={() => onViewProduct(product)}
                    className="cursor-pointer transition-colors hover:bg-muted/35"
                  >
                    <TableCell>
                      <div className="flex items-center gap-3 min-w-[210px]">
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border bg-muted flex items-center justify-center">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={product.name}
                              className="h-full w-full object-cover"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src = "/placeholder.svg";
                              }}
                            />
                          ) : (
                            <Package className="h-5 w-5 text-muted-foreground/60" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-foreground truncate max-w-[260px]">
                            {product.name}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                            <span>{product.categoryName || "بدون دسته"}</span>
                            {product.brandName && (
                              <>
                                <span>•</span>
                                <span>{product.brandName}</span>
                              </>
                            )}
                            {express && (
                              <span className="inline-flex items-center gap-0.5 text-primary">
                                <Zap className="h-3 w-3" />
                                ارسال سریع
                              </span>
                            )}
                            {rating > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-amber-500 tabular-nums">
                                <Star className="h-3 w-3 fill-current" />
                                {rating.toLocaleString("fa-IR")}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </TableCell>

                    <TableCell className="text-right">
                      <div className="font-semibold tabular-nums text-foreground">
                        {price > 0 ? formatPrice(price) : "—"}
                      </div>
                      {margin !== null && (
                        <div className="mt-0.5">
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[10px] px-1.5 py-0 tabular-nums",
                              margin >= 20
                                ? "bg-success/10 text-success border-success/25"
                                : margin < 10
                                ? "bg-warning/15 text-warning border-warning/30"
                                : "bg-muted text-muted-foreground"
                            )}
                          >
                            سود {formatPersianNumber(Math.round(margin))}٪
                          </Badge>
                        </div>
                      )}
                    </TableCell>

                    <TableCell className="text-right">
                      <div className="flex items-center gap-2">
                        <span className={cn("h-2 w-2 rounded-full shrink-0", stockMeta.dot)} />
                        <span className="font-medium tabular-nums">
                          {formatPersianNumber(stock)}
                        </span>
                        <Badge
                          variant="outline"
                          className={cn("text-[10px] px-1.5 py-0", stockMeta.pill)}
                        >
                          {stockMeta.label}
                        </Badge>
                      </div>
                    </TableCell>

                    <TableCell className="text-right">
                      <div className="flex flex-col items-start gap-1">
                        <Badge
                          variant={product.status === "active" ? "default" : "secondary"}
                          className="text-xs"
                        >
                          {product.status === "active" ? "منتشر شده" : "غیرفعال"}
                        </Badge>
                        {product.availability === "draft" && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 text-muted-foreground">
                            پیش‌نویس
                          </Badge>
                        )}
                        {product.availability === "discontinued" && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-destructive/10 text-destructive border-destructive/25">
                            متوقف‌شده
                          </Badge>
                        )}
                      </div>
                    </TableCell>

                    <TableCell className="text-left" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1.5">
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => onViewProduct(product)}
                          aria-label="مشاهده محصول"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8 hover:border-primary/40 hover:text-primary"
                          onClick={() => setEditingProduct(product)}
                          aria-label="ویرایش محصول"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                          onClick={() => setDeletingProduct(product)}
                          aria-label="حذف محصول"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {editingProduct && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/40 backdrop-blur-[1px]">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          }
        >
          <EditProductDialog
            open={!!editingProduct}
            onOpenChange={(open) => !open && setEditingProduct(null)}
            product={editingProduct}
          />
        </Suspense>
      )}

      <AlertDialog
        open={!!deletingProduct}
        onOpenChange={(open) => !open && setDeletingProduct(null)}
      >
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-destructive/10">
                <AlertTriangle className="h-5 w-5 text-destructive" />
              </div>
              <div className="text-right">
                <AlertDialogTitle>حذف محصول</AlertDialogTitle>
                <AlertDialogDescription>
                  این عملیات قابل بازگشت نیست.
                </AlertDialogDescription>
              </div>
            </div>
          </AlertDialogHeader>
          <div className="rounded-md border border-border bg-muted/30 p-3 text-sm text-foreground">
            آیا از حذف محصول{" "}
            <span className="font-semibold">«{deletingProduct?.name}»</span>{" "}
            اطمینان دارید؟
          </div>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              انصراف
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                if (deletingProduct) deleteMutation.mutate(deletingProduct.id);
              }}
              disabled={deleteMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteMutation.isPending ? "در حال حذف..." : "حذف محصول"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
