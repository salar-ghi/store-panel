import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
import { Coins, TicketPercent } from "lucide-react";
import { usePricingPromoEffectiveness } from "@/hooks/use-behavior-analytics";
import { PRICING_STRATEGY_LABELS } from "@/lib/behavior-analytics";
import { formatPersianNumber, formatPrice } from "@/lib/format";
import { BehaviorRange } from "@/types/behavior";
import { BehaviorEmptyState } from "./BehaviorEmptyState";
import { cn } from "@/lib/utils";

interface PricingPromoPanelProps {
  range: BehaviorRange;
}

export function PricingPromoPanel({ range }: PricingPromoPanelProps) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const { data: result, isLoading, isFetching } = usePricingPromoEffectiveness({
    range,
    page,
    pageSize,
  });

  const payload = result?.data;
  const strategies = payload?.strategies ?? [];
  const promos = payload?.promos ?? [];
  const promosTotalCount = payload?.promosTotalCount ?? 0;
  const endpointAvailable = result?.endpointAvailable ?? true;

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-[220px] rounded-xl" />
        <Skeleton className="h-[250px] rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* PricingStrategy Breakdown */}
      <Card className="border-border/70 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Coins className="h-4 w-4 text-primary" />
            <div>
              <CardTitle className="text-base sm:text-lg">
                اثربخشی استراتژی قیمت‌گذاری (pricingStrategy)
              </CardTitle>
              <CardDescription className="text-xs">
                مقایسه نرخ افزودن به سبد، تبدیل خرید و حاشیه سود بین <code className="font-mono">fifo</code>،{" "}
                <code className="font-mono">latest</code>، <code className="font-mono">lowest</code> و <code className="font-mono">average</code>
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {strategies.length === 0 ? (
            <BehaviorEmptyState
              endpoint="/api/Activity?eventType=add_to_cart"
              endpointAvailable={endpointAvailable}
              emptyText="داده‌ای با کلید pricingStrategy در رویدادهای اخیر ثبت نشده است."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {strategies.map((s) => (
                <div
                  key={s.pricingStrategy}
                  className="rounded-xl border border-border/70 bg-muted/20 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">
                      {PRICING_STRATEGY_LABELS[s.pricingStrategy] ?? s.pricingStrategy}
                    </span>
                    {s.avgMarginPct !== undefined && (
                      <Badge variant="outline" className="text-[10px] tabular-nums">
                        حاشیه {s.avgMarginPct.toLocaleString("fa-IR", { maximumFractionDigits: 1 })}٪
                      </Badge>
                    )}
                  </div>
                  <div className="text-xl font-bold tabular-nums text-primary">
                    {s.conversionPct.toLocaleString("fa-IR", { maximumFractionDigits: 2 })}٪{" "}
                    <span className="text-xs font-normal text-muted-foreground">تبدیل خرید</span>
                  </div>
                  <div className="space-y-1 text-xs text-muted-foreground tabular-nums">
                    <div className="flex justify-between">
                      <span>نرخ افزودن به سبد:</span>
                      <span className="font-medium text-foreground">
                        {s.addToCartRatePct.toLocaleString("fa-IR", { maximumFractionDigits: 1 })}٪
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>تعداد خرید / بازدید:</span>
                      <span>
                        {formatPersianNumber(s.purchases)} / {formatPersianNumber(s.views)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>درآمد کل:</span>
                      <span className="font-medium text-success">{formatPrice(s.revenue)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Promo Code Attempts */}
      <Card className="border-border/70 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TicketPercent className="h-4 w-4 text-success" />
              <div>
                <CardTitle className="text-base sm:text-lg">
                  عملکرد و خطای کدهای تخفیف (promo_code_attempt)
                </CardTitle>
                <CardDescription className="text-xs">
                  کدهای تخفیفی که در تسویه با خطا یا شکست مواجه می‌شوند و باعث رهاکردن سبد می‌شوند
                </CardDescription>
              </div>
            </div>
            <Badge variant="outline" className="tabular-nums text-xs">
              موفقیت کل:{" "}
              {(payload?.overallPromoSuccessPct ?? 0).toLocaleString("fa-IR", {
                maximumFractionDigits: 1,
              })}
              ٪
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {promos.length === 0 ? (
            <BehaviorEmptyState
              endpoint="/api/Activity?eventType=promo_code_attempt"
              endpointAvailable={endpointAvailable}
              emptyText="تلاشی برای ثبت کد تخفیف در این بازه گزارش نشده است."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="text-right">کد تخفیف</TableHead>
                    <TableHead className="text-right">کل تلاش‌ها</TableHead>
                    <TableHead className="text-right">موفق / ناموفق</TableHead>
                    <TableHead className="text-right">نرخ موفقیت</TableHead>
                    <TableHead className="text-right">علت خطای پرتکرار</TableHead>
                    <TableHead className="text-right">درآمد منتسب</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {promos.map((p) => (
                    <TableRow key={p.code}>
                      <TableCell>
                        <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs font-semibold" dir="ltr">
                          {p.code}
                        </code>
                      </TableCell>
                      <TableCell className="tabular-nums">{formatPersianNumber(p.attempts)}</TableCell>
                      <TableCell className="tabular-nums">
                        <span className="text-success font-medium">
                          {formatPersianNumber(p.successCount)}
                        </span>
                        {" / "}
                        <span className="text-destructive font-medium">
                          {formatPersianNumber(p.failCount)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn(
                            "tabular-nums text-[11px]",
                            p.successRatePct >= 75
                              ? "bg-success/10 text-success border-success/25"
                              : p.successRatePct >= 45
                              ? "bg-warning/15 text-warning border-warning/30"
                              : "bg-destructive/10 text-destructive border-destructive/25"
                          )}
                        >
                          {p.successRatePct.toLocaleString("fa-IR", { maximumFractionDigits: 1 })}٪
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {p.topFailReason || "—"}
                      </TableCell>
                      <TableCell className="tabular-nums font-semibold">
                        {formatPrice(p.attributedRevenue)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {promosTotalCount > 0 && (
            <DataTablePagination
              pageIndex={page}
              pageSize={pageSize}
              totalCount={promosTotalCount}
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
