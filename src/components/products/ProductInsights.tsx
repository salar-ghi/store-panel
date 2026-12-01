import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Product, ProductFocusFilter } from "@/types/product";
import { computeCatalogHealth, computeProductMarginPercent } from "@/lib/dashboard-insights";
import { formatPersianNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AlertTriangle, ArrowLeft, Boxes, CircleCheck, PackageX, Percent } from "lucide-react";

interface ProductInsightsProps {
  products: Product[];
  totalCount: number;
  /** "catalog" = stats cover every product; "page" = stats cover the current page only. */
  scope: "catalog" | "page";
  activeFocus?: ProductFocusFilter;
  isLoading?: boolean;
  onShowLowStock?: () => void;
  onShowOutOfStock?: () => void;
}

interface Tile {
  key: string;
  label: string;
  value: string;
  hint: string;
  icon: React.ReactNode;
  tone: "neutral" | "success" | "warning" | "danger" | "primary";
  onClick?: () => void;
}

const toneStyles: Record<Tile["tone"], { icon: string; ring: string }> = {
  neutral: { icon: "bg-muted text-foreground", ring: "" },
  primary: { icon: "bg-primary/10 text-primary", ring: "" },
  success: { icon: "bg-success/10 text-success", ring: "" },
  warning: { icon: "bg-warning/15 text-warning", ring: "hover:border-warning/50" },
  danger: { icon: "bg-destructive/10 text-destructive", ring: "hover:border-destructive/50" },
};

export function ProductInsights({
  products,
  totalCount,
  scope,
  activeFocus = "all",
  isLoading,
  onShowLowStock,
  onShowOutOfStock,
}: ProductInsightsProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-[76px] rounded-xl" />
        ))}
      </div>
    );
  }

  const health = computeCatalogHealth(products);
  const margins = products
    .map(computeProductMarginPercent)
    .filter((m): m is number => m !== null);
  const avgMargin = margins.length
    ? Math.round(margins.reduce((a, b) => a + b, 0) / margins.length)
    : null;
  const activePct = health.totalShown
    ? Math.round((health.activeCount / health.totalShown) * 100)
    : 0;
  const scopeHint = scope === "page" ? "در صفحه جاری" : "در کل کاتالوگ";

  const tiles: Tile[] = [
    {
      key: "total",
      label: "کل محصولات",
      value: formatPersianNumber(totalCount),
      hint: `${formatPersianNumber(health.activeCount)} فعال (${formatPersianNumber(activePct)}٪)`,
      icon: <Boxes className="h-4 w-4" />,
      tone: "primary",
    },
    {
      key: "healthy",
      label: "موجودی سالم",
      value: formatPersianNumber(health.healthyStockCount),
      hint: scopeHint,
      icon: <CircleCheck className="h-4 w-4" />,
      tone: "success",
    },
    {
      key: "low",
      label: "رو به اتمام",
      value: formatPersianNumber(health.lowStockCount),
      hint: health.lowStockCount > 0 ? "نیاز به سفارش مجدد" : scopeHint,
      icon: <AlertTriangle className="h-4 w-4" />,
      tone: health.lowStockCount > 0 ? "warning" : "neutral",
      onClick: health.lowStockCount > 0 ? onShowLowStock : undefined,
    },
    {
      key: "out",
      label: "ناموجود",
      value: formatPersianNumber(health.outOfStockCount),
      hint: health.outOfStockCount > 0 ? "فروش از دست رفته" : scopeHint,
      icon: <PackageX className="h-4 w-4" />,
      tone: health.outOfStockCount > 0 ? "danger" : "neutral",
      onClick: health.outOfStockCount > 0 ? onShowOutOfStock : undefined,
    },
    {
      key: "margin",
      label: "میانگین حاشیه سود",
      value: avgMargin === null ? "—" : `${formatPersianNumber(avgMargin)}٪`,
      hint: avgMargin === null ? "قیمت خرید ثبت نشده" : scopeHint,
      icon: <Percent className="h-4 w-4" />,
      tone: avgMargin === null ? "neutral" : avgMargin < 10 ? "warning" : "success",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      {tiles.map((t) => {
        const styles = toneStyles[t.tone];
        const interactive = !!t.onClick;
        const content = (
          <div className="flex items-start gap-3">
            <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", styles.icon)}>
              {t.icon}
            </span>
            <div className="min-w-0 flex-1 text-right">
              <p className="truncate text-[11px] font-medium text-muted-foreground">{t.label}</p>
              <p className="text-xl font-bold leading-7 tabular-nums tracking-tight">{t.value}</p>
              <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
                {t.hint}
                {interactive && <ArrowLeft className="h-3 w-3 shrink-0" />}
              </p>
            </div>
          </div>
        );

        const isActive =
          (t.key === "low" && activeFocus === "low_stock") ||
          (t.key === "out" && activeFocus === "out_of_stock");

        return (
          <Card
            key={t.key}
            className={cn(
              "p-3 shadow-sm transition-all",
              t.key === "margin" && "col-span-2 lg:col-span-1",
              interactive && cn("cursor-pointer", styles.ring),
              isActive && "ring-2 ring-primary border-primary/60 bg-primary/5"
            )}
          >
            {interactive ? (
              <button type="button" onClick={t.onClick} className="w-full focus:outline-none">
                {content}
              </button>
            ) : (
              content
            )}
          </Card>
        );
      })}
    </div>
  );
}
