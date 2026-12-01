import { Link } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Crown,
  Flame,
  Package,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  DashboardActionInsight,
  DashboardExecutiveSummary,
  InsightSeverity,
  formatCompactToman,
} from "@/lib/dashboard-insights";
import { Product } from "@/types/product";
import { getProductPrice, getProductStock } from "@/data/ordersData";
import { getStockHealth } from "@/lib/product-facets";
import { getImageUrl } from "@/lib/image-upload";
import { formatPersianNumber, formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

interface SalesFocusPanelProps {
  summary: DashboardExecutiveSummary;
  watchlistProducts: Product[];
  isLoading?: boolean;
  isProductsLoading?: boolean;
}

const severityMeta: Record<
  InsightSeverity,
  {
    border: string;
    bg: string;
    badge: string;
    iconWrap: string;
    icon: React.ReactNode;
  }
> = {
  urgent: {
    border: "border-destructive/30 hover:border-destructive/50",
    bg: "bg-gradient-to-bl from-destructive/10 via-card to-card",
    badge: "bg-destructive/15 text-destructive border-destructive/25",
    iconWrap: "bg-destructive/15 text-destructive",
    icon: <ShieldAlert className="h-4 w-4" />,
  },
  warning: {
    border: "border-warning/30 hover:border-warning/50",
    bg: "bg-gradient-to-bl from-warning/10 via-card to-card",
    badge: "bg-warning/15 text-warning border-warning/25",
    iconWrap: "bg-warning/15 text-warning",
    icon: <AlertTriangle className="h-4 w-4" />,
  },
  opportunity: {
    border: "border-primary/25 hover:border-primary/45",
    bg: "bg-gradient-to-bl from-primary/10 via-card to-card",
    badge: "bg-primary/10 text-primary border-primary/20",
    iconWrap: "bg-primary/15 text-primary",
    icon: <Flame className="h-4 w-4" />,
  },
  positive: {
    border: "border-success/25 hover:border-success/45",
    bg: "bg-gradient-to-bl from-success/10 via-card to-card",
    badge: "bg-success/15 text-success border-success/25",
    iconWrap: "bg-success/15 text-success",
    icon: <Crown className="h-4 w-4" />,
  },
};

function InsightCard({ insight }: { insight: DashboardActionInsight }) {
  const meta = severityMeta[insight.severity];
  return (
    <div
      className={cn(
        "group flex flex-col justify-between rounded-xl border p-4 transition-all duration-200 hover:shadow-sm",
        meta.border,
        meta.bg
      )}
    >
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", meta.iconWrap)}>
              {meta.icon}
            </span>
            <Badge variant="outline" className={cn("text-[11px] font-medium", meta.badge)}>
              {insight.badge}
            </Badge>
          </div>
          {insight.metricLabel && (
            <span className="shrink-0 rounded-md bg-background/80 px-2 py-0.5 text-xs font-semibold tabular-nums text-foreground border border-border/60">
              {insight.metricLabel}
            </span>
          )}
        </div>

        <div className="space-y-1">
          <h4 className="text-sm font-semibold leading-snug text-foreground">
            {insight.title}
          </h4>
          <p className="text-xs leading-relaxed text-muted-foreground line-clamp-2">
            {insight.description}
          </p>
        </div>
      </div>

      <div className="pt-3 mt-2 border-t border-border/50 flex justify-end">
        <Button
          asChild
          variant="ghost"
          size="sm"
          className="h-7 px-2.5 text-xs font-medium text-primary hover:bg-primary/10 hover:text-primary"
        >
          <Link to={insight.to} className="inline-flex items-center gap-1">
            {insight.ctaLabel}
            <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
          </Link>
        </Button>
      </div>
    </div>
  );
}

export function SalesFocusPanel({
  summary,
  watchlistProducts,
  isLoading,
  isProductsLoading,
}: SalesFocusPanelProps) {
  if (isLoading) {
    return (
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-[290px] rounded-xl lg:col-span-2" />
        <Skeleton className="h-[290px] rounded-xl" />
      </div>
    );
  }

  const criticalProducts = [...watchlistProducts]
    .filter((p) => {
      const h = getStockHealth(p);
      return h === "out" || h === "low";
    })
    .sort((a, b) => getProductStock(a) - getProductStock(b))
    .slice(0, 4);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {/* Actionable Sales & Conversion Levers */}
      <Card className="lg:col-span-2 border-border/70 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <CardTitle className="text-base sm:text-lg">نقاط تمرکز فروش و رشد درآمد</CardTitle>
                <CardDescription className="text-xs">
                  اقدامات اولویت‌دار بر اساس رفتار خرید، حاشیه سود و وضعیت موجودی فروشگاه
                </CardDescription>
              </div>
            </div>
            <Button asChild variant="outline" size="sm" className="h-8 text-xs gap-1">
              <Link to="/analytics">
                گزارش تحلیلی کامل
                <ArrowLeft className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2">
            {summary.insights.map((insight) => (
              <InsightCard key={insight.id} insight={insight} />
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Executive Spotlight & Stockout Watchlist */}
      <Card className="border-border/70 shadow-sm flex flex-col justify-between bg-gradient-to-b from-card to-muted/20">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base sm:text-lg">نبض عملیات و کالاهای حساس</CardTitle>
              <CardDescription className="text-xs">
                خلاصه سودآوری و کالاهای نیازمند تامین
              </CardDescription>
            </div>
            <TrendingUp className="h-4 w-4 text-primary shrink-0" />
          </div>
        </CardHeader>

        <CardContent className="space-y-4 flex-1 flex flex-col justify-between">
          {/* Compact executive profitability & demand strip */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-border/60 bg-background/80 p-3">
              <div className="text-[11px] text-muted-foreground">سود دوره</div>
              <div className="mt-1 text-sm font-bold tabular-nums text-foreground truncate">
                {summary.netProfitTotal > 0
                  ? formatCompactToman(summary.netProfitTotal)
                  : "—"}
              </div>
              <div className="mt-0.5 text-[11px] text-success font-medium tabular-nums">
                {summary.grossMarginPercent !== null
                  ? `میانگین حاشیه سود ${summary.grossMarginPercent.toLocaleString("fa-IR")}٪`
                  : "حاشیه سود ثبت‌نشده"}
              </div>
            </div>

            <div className="rounded-xl border border-border/60 bg-background/80 p-3">
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Clock className="h-3 w-3" />
                پیک سفارشات
              </div>
              <div className="mt-1 text-sm font-bold text-foreground truncate">
                {summary.peakWindow
                  ? `${summary.peakWindow.day} • ${summary.peakWindow.hourLabel}`
                  : "—"}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground truncate">
                {summary.topCategory
                  ? `دسته برتر: ${summary.topCategory.name} (${formatPersianNumber(summary.topCategory.sharePercent)}٪)`
                  : "در انتظار داده فروش"}
              </div>
            </div>
          </div>

          {/* Low/out-of-stock critical watchlist */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground">هشدار اتمام موجودی کاتالوگ</span>
              <Link
                to="/products?focus=low_stock"
                className="text-primary hover:underline text-[11px] font-medium"
              >
                مشاهده در محصولات
              </Link>
            </div>

            {isProductsLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 rounded-lg" />
                ))}
              </div>
            ) : criticalProducts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-success/30 bg-success/5 p-3.5 text-center">
                <p className="text-xs font-medium text-success">
                  موجودی کالاهای بررسی‌شده در وضعیت مطلوب است
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  هیچ کالای بحرانی در نمونه‌گیری اخیر شناسایی نشد
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {criticalProducts.map((product) => {
                  const stock = getProductStock(product);
                  const health = getStockHealth(product);
                  const thumb = getImageUrl(product.coverImage || product.images?.[0]);
                  const price = getProductPrice(product);

                  return (
                    <Link
                      key={product.id}
                      to={`/products?focus=${health === "out" ? "out_of_stock" : "low_stock"}`}
                      className="flex items-center gap-2.5 rounded-xl border border-border/60 bg-background/80 p-2 transition-colors hover:border-primary/40 hover:bg-muted/30"
                    >
                      <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg border bg-muted flex items-center justify-center">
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
                          <Package className="h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-foreground">
                          {product.name}
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground tabular-nums">
                          {price > 0 ? formatPrice(price) : product.categoryName || "—"}
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          "shrink-0 text-[10px] tabular-nums",
                          health === "out"
                            ? "bg-destructive/10 text-destructive border-destructive/25"
                            : "bg-warning/15 text-warning border-warning/30"
                        )}
                      >
                        {health === "out" ? "ناموجود" : `${formatPersianNumber(stock)} عدد`}
                      </Badge>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
