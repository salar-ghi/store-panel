import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DataTablePagination } from "@/components/ui/data-table-pagination";
import { BookOpen, Package, Search, Sparkles, TrendingUp } from "lucide-react";
import { useMerchandisingMatrix } from "@/hooks/use-behavior-analytics";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  PRICING_STRATEGY_LABELS,
  diagnoseMerchandisingRow,
} from "@/lib/behavior-analytics";
import { getImageUrl } from "@/lib/image-upload";
import { formatPersianNumber, formatPrice } from "@/lib/format";
import { BehaviorRange, MerchandisingFocusMode } from "@/types/behavior";
import { BehaviorEmptyState } from "./BehaviorEmptyState";
import { cn } from "@/lib/utils";

interface MerchandisingMatrixPanelProps {
  range: BehaviorRange;
}

const MODE_TABS: { key: MerchandisingFocusMode; label: string; hint: string }[] = [
  { key: "all", label: "همه محصولات", hint: "رتبه‌بندی ترکیبی عملکرد قیف محصول" },
  { key: "low_ctr", label: "CTR ضعیف", hint: "نمایش بالا اما کلیک کم ← اصلاح عنوان، تصویر یا قیمت کارت" },
  { key: "weak_pdp", label: "نیاز به تقویت صفحه محصول", hint: "بازدید بالا در حالت موجود اما افزودن به سبد پایین (بررسی معرفی/قیمت)" },
  { key: "restock_priority", label: "اولویت تامین (فروش از دست رفته)", hint: "بازدید بالا یا انتخاب تنوع ناموجود ← لیست فوری خرید" },
];

const diagnosisBadge = {
  low_ctr: {
    label: "اصلاح عنوان / تصویر / قیمت کارت",
    cls: "bg-warning/15 text-warning border-warning/30",
  },
  weak_pdp: {
    label: "بازبینی قیمت یا معرفی محصول",
    cls: "bg-primary/10 text-primary border-primary/25",
  },
  restock_priority: {
    label: "تامین فوری موجودی",
    cls: "bg-destructive/10 text-destructive border-destructive/25",
  },
  healthy: {
    label: "عملکرد متعادل",
    cls: "bg-success/10 text-success border-success/25",
  },
} as const;

export function MerchandisingMatrixPanel({ range }: MerchandisingMatrixPanelProps) {
  const [mode, setMode] = useState<MerchandisingFocusMode>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 350);

  const { data: result, isLoading, isFetching } = useMerchandisingMatrix({
    range,
    mode,
    page,
    pageSize,
    search: debouncedSearch || undefined,
  });

  const payload = result?.data;
  const rows = payload?.items ?? [];
  const totalCount = payload?.totalCount ?? 0;
  const intro = payload?.introComparison;
  const endpointAvailable = result?.endpointAvailable ?? true;

  return (
    <div className="space-y-4">
      {/* hasIntroduction: true vs false conversion lift banner */}
      <Card className="border-primary/20 bg-gradient-to-l from-primary/5 via-card to-card shadow-none">
        <CardContent className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <BookOpen className="h-5 w-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-semibold">تاثیر محتوای معرفی محصول (hasIntroduction)</h4>
                <Badge variant="outline" className="text-[10px]">
                  متخصص محصول
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                مقایسه نرخ افزودن به سبد و خرید برای محصولاتی که بخش معرفی بلاگ‌مانند کامل دارند در برابر محصولات بدون معرفی
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 shrink-0">
            <div className="rounded-xl border border-success/25 bg-success/5 px-3.5 py-2 text-right">
              <div className="text-[11px] text-muted-foreground">دارای معرفی (true)</div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="text-lg font-bold tabular-nums text-success">
                  {(intro?.withIntroAddToCartPct ?? 0).toLocaleString("fa-IR", { maximumFractionDigits: 1 })}٪
                </span>
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  ({formatPersianNumber(intro?.withIntroViews ?? 0)} بازدید)
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-right">
              <div className="text-[11px] text-muted-foreground">بدون معرفی (false)</div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="text-lg font-bold tabular-nums text-foreground">
                  {(intro?.withoutIntroAddToCartPct ?? 0).toLocaleString("fa-IR", { maximumFractionDigits: 1 })}٪
                </span>
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  ({formatPersianNumber(intro?.withoutIntroViews ?? 0)} بازدید)
                </span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Merchandising Matrix Table */}
      <Card className="border-border/70 shadow-sm">
        <CardHeader className="pb-3 space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                <Sparkles className="h-4 w-4 text-primary" />
                ماتریس مرچندایزینگ محصولات (Top 20 Server-Paged)
              </CardTitle>
              <CardDescription className="text-xs">
                {MODE_TABS.find((t) => t.key === mode)?.hint}
              </CardDescription>
            </div>

            <div className="relative w-full lg:w-64">
              <Search className="absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="جستجوی نام محصول یا دسته..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="h-9 pr-8 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {MODE_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setMode(t.key);
                  setPage(1);
                }}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
                  mode === t.key
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-border bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-12 rounded-lg" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <BehaviorEmptyState
              endpoint="/api/Activity/analytics/products"
              endpointAvailable={endpointAvailable}
              emptyText="داده‌ای برای ماتریس مرچندایزینگ در این فیلتر یافت نشد."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="text-right">محصول</TableHead>
                    <TableHead className="text-right">نمایش / کلیک (CTR)</TableHead>
                    <TableHead className="text-right">بازدید ← سبد</TableHead>
                    <TableHead className="text-right">خرید و درآمد</TableHead>
                    <TableHead className="text-right">موجودی و معرفی</TableHead>
                    <TableHead className="text-right">تشخیص و اقدام پیشنهادی</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => {
                    const diagnosis = diagnoseMerchandisingRow(row);
                    const badge = diagnosisBadge[diagnosis];
                    const thumb = getImageUrl(row.coverImage);

                    return (
                      <TableRow key={row.productId}>
                        <TableCell>
                          <div className="flex items-center gap-2.5 min-w-[180px]">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                              {thumb ? (
                                <img
                                  src={thumb}
                                  alt={row.productName}
                                  className="h-full w-full object-cover"
                                  onError={(e) => {
                                    (e.target as HTMLImageElement).src = "/placeholder.svg";
                                  }}
                                />
                              ) : (
                                <Package className="h-4 w-4 text-muted-foreground" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate max-w-[210px] text-sm font-medium">
                                {row.productName}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {row.categoryName || "—"}
                                {row.pricingStrategy
                                  ? ` • ${PRICING_STRATEGY_LABELS[row.pricingStrategy] ?? row.pricingStrategy}`
                                  : ""}
                              </p>
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="tabular-nums">
                          <div className="text-xs font-semibold">
                            {formatPersianNumber(row.impressions)} / {formatPersianNumber(row.clicks)}
                          </div>
                          <div
                            className={cn(
                              "text-[11px] font-medium",
                              row.ctrPct < 2 ? "text-warning" : "text-muted-foreground"
                            )}
                          >
                            CTR: {row.ctrPct.toLocaleString("fa-IR", { maximumFractionDigits: 2 })}٪
                          </div>
                        </TableCell>

                        <TableCell className="tabular-nums">
                          <div className="text-xs font-semibold">
                            {formatPersianNumber(row.views)} ← {formatPersianNumber(row.addToCarts)}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            نرخ سبد: {row.addToCartRatePct.toLocaleString("fa-IR", { maximumFractionDigits: 1 })}٪
                            {row.quickViews > 0 ? ` • نمای سریع: ${formatPersianNumber(row.quickViews)}` : ""}
                            {row.removeFromCarts > 0 ? ` • حذف سبد: ${formatPersianNumber(row.removeFromCarts)}` : ""}
                          </div>
                        </TableCell>

                        <TableCell className="tabular-nums">
                          <div className="flex items-center gap-1 text-xs font-semibold">
                            <TrendingUp className="h-3 w-3 text-success" />
                            {formatPersianNumber(row.purchases)} فروش
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {row.inStock
                              ? row.revenue > 0
                                ? formatPrice(row.revenue)
                                : row.wishlistToggles > 0
                                ? `${formatPersianNumber(row.wishlistToggles)} علاقه‌مندی`
                                : "—"
                              : `فروش از دست‌رفته: ${formatPrice(row.lostRevenueEstimate)}`}
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="flex flex-col gap-1">
                            <Badge
                              variant="outline"
                              className={cn(
                                "w-fit text-[10px]",
                                row.inStock
                                  ? "bg-success/10 text-success border-success/25"
                                  : "bg-destructive/10 text-destructive border-destructive/25"
                              )}
                            >
                              {row.inStock
                                ? "موجود"
                                : `ناموجود (${formatPersianNumber(row.oosVariantSelects)} کلیک تنوع)`}
                            </Badge>
                            <span className="text-[10px] text-muted-foreground">
                              معرفی: {row.hasIntroduction ? "دارد" : "ندارد"}
                            </span>
                          </div>
                        </TableCell>

                        <TableCell>
                          <Badge variant="outline" className={cn("text-[11px]", badge.cls)}>
                            {badge.label}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {totalCount > 0 && (
            <DataTablePagination
              pageIndex={page}
              pageSize={pageSize}
              totalCount={totalCount}
              pageSizeOptions={[10, 20, 50]}
              onPageChange={setPage}
              onPageSizeChange={(s) => {
                setPageSize(s);
                setPage(1);
              }}
              isLoading={isFetching}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
