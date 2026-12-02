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
import { AlertTriangle, Monitor, Smartphone, TrendingDown } from "lucide-react";
import { FunnelExtraction } from "@/types/behavior";
import { formatPersianNumber, formatPrice } from "@/lib/format";
import { BehaviorEmptyState } from "./BehaviorEmptyState";
import { cn } from "@/lib/utils";

interface FunnelWaterfallPanelProps {
  data?: FunnelExtraction;
  endpointAvailable: boolean;
  isLoading: boolean;
}

export function FunnelWaterfallPanel({
  data,
  endpointAvailable,
  isLoading,
}: FunnelWaterfallPanelProps) {
  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-[320px] rounded-xl" />
        <Skeleton className="h-[220px] rounded-xl" />
      </div>
    );
  }

  const steps = data?.steps ?? [];
  const friction = data?.checkoutFriction ?? [];
  const maxSessions = Math.max(1, ...steps.map((s) => s.totalSessions));

  return (
    <div className="space-y-5">
      {/* Conversion Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4 shadow-none">
          <p className="text-xs text-muted-foreground">تبدیل کل قیف (نشست ← خرید)</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-primary">
            {(data?.overallConversionPct ?? 0).toLocaleString("fa-IR", { maximumFractionDigits: 2 })}٪
          </p>
        </Card>
        <Card className="p-4 shadow-none">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">تبدیل موبایل</p>
            <Smartphone className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums">
            {(data?.mobileConversionPct ?? 0).toLocaleString("fa-IR", { maximumFractionDigits: 2 })}٪
          </p>
        </Card>
        <Card className="p-4 shadow-none">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">تبدیل دسکتاپ</p>
            <Monitor className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums">
            {(data?.desktopConversionPct ?? 0).toLocaleString("fa-IR", { maximumFractionDigits: 2 })}٪
          </p>
        </Card>
        <Card className="p-4 shadow-none">
          <p className="text-xs text-muted-foreground">
            {data?.hasGranularCheckoutSteps
              ? "عبور از دروازه ورود (checkout_step:0)"
              : "تبدیل سبد به تسویه (و درآمد قیف)"}
          </p>
          <p
            className={cn(
              "mt-1 text-2xl font-bold tabular-nums",
              (data?.authGatePassPct ?? 0) < 60 ? "text-warning" : "text-success"
            )}
          >
            {(data?.authGatePassPct ?? 0).toLocaleString("fa-IR", { maximumFractionDigits: 1 })}٪
          </p>
          {(data?.totalRevenue ?? 0) > 0 && (
            <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
              {formatPersianNumber(data?.totalPurchases ?? 0)} سفارش • {formatPrice(data?.totalRevenue ?? 0)}
            </p>
          )}
        </Card>
      </div>

      {/* Funnel Waterfall */}
      <Card className="border-border/70 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base sm:text-lg">آبشار قیف فروش و ریزش مرحله‌ای</CardTitle>
          <CardDescription className="text-xs">
            مسیر کامل کاربر از <code className="font-mono">session_start</code> تا{" "}
            <code className="font-mono">checkout_step:0..3</code> و <code className="font-mono">purchase</code> به تفکیک موبایل و دسکتاپ
          </CardDescription>
        </CardHeader>
        <CardContent>
          {steps.length === 0 ? (
            <BehaviorEmptyState
              endpoint="/api/Activity/analytics/dashboard"
              endpointAvailable={endpointAvailable}
              emptyText="رویدادی برای ترسیم قیف فروش در بازه انتخاب‌شده ثبت نشده است. اگر تازه رویداد ارسال شده، دکمه «بروزرسانی تجمیع امروز» را بزنید."
            />
          ) : (
            <div className="space-y-3">
              {steps.map((step, index) => {
                const widthPct = Math.max(4, Math.round((step.totalSessions / maxSessions) * 100));
                const mobileShare = step.totalSessions
                  ? Math.round((step.mobileSessions / step.totalSessions) * 100)
                  : 0;
                const isSevereDrop = step.dropOffPct >= 45;

                return (
                  <div
                    key={step.key}
                    className="rounded-xl border border-border/60 bg-muted/15 p-3.5 transition-colors hover:bg-muted/30"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary tabular-nums">
                          {formatPersianNumber(index + 1)}
                        </span>
                        <span className="font-semibold text-sm text-foreground">{step.label}</span>
                        <code className="hidden sm:inline rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground" dir="ltr">
                          {step.eventName}
                          {step.checkoutStep !== undefined ? `:${step.checkoutStep}` : ""}
                        </code>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                        <span className="font-bold text-foreground">
                          {formatPersianNumber(step.totalSessions)}{" "}
                          {step.isEventCount ? "رویداد" : "نشست"}
                        </span>
                        <Badge variant="outline" className="text-[11px]">
                          تبدیل گام: {step.stepConversionPct.toLocaleString("fa-IR", { maximumFractionDigits: 1 })}٪
                        </Badge>
                        {step.dropOffCount > 0 && (
                          <Badge
                            variant="outline"
                            className={cn(
                              "gap-1 text-[11px]",
                              isSevereDrop
                                ? "bg-destructive/10 text-destructive border-destructive/25"
                                : "bg-warning/10 text-warning border-warning/25"
                            )}
                          >
                            <TrendingDown className="h-3 w-3" />
                            ریزش {formatPersianNumber(step.dropOffCount)} ({step.dropOffPct.toLocaleString("fa-IR", { maximumFractionDigits: 1 })}٪)
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-gradient-to-l from-primary to-accent transition-all duration-300"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
                      <span className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <Smartphone className="h-3 w-3" />
                          موبایل: {formatPersianNumber(step.mobileSessions)} ({formatPersianNumber(mobileShare)}٪)
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Monitor className="h-3 w-3" />
                          دسکتاپ: {formatPersianNumber(step.desktopSessions)}
                        </span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Checkout Friction Hotspots */}
      <Card className="border-border/70 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-warning" />
            <div>
              <CardTitle className="text-base">نقاط اصطکاک در تسویه حساب (checkout_friction)</CardTitle>
              <CardDescription className="text-xs">
                فیلدها و مراحل خطادار (<code className="font-mono">postalCode</code>،{" "}
                <code className="font-mono">phone</code>، <code className="font-mono">submit</code> و...) که بیشترین فروش را متوقف می‌کنند
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {friction.length === 0 ? (
            <BehaviorEmptyState
              endpoint="/api/Activity?eventType=checkout_friction"
              endpointAvailable={endpointAvailable}
              emptyText="رویداد اصطکاک تسویه حساب در این بازه ثبت نشده است (نکته فنی بک‌اند: برای ذخیره رویدادهای checkout_friction از فروشگاه، نام «checkout_friction» را به AllowedEventTypes در ActivityEventNormalizer اضافه کنید)."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead className="text-right">گام تسویه</TableHead>
                  <TableHead className="text-right">فیلد / نقطه خطا</TableHead>
                  <TableHead className="text-right">دستگاه</TableHead>
                  <TableHead className="text-right">تعداد خطا</TableHead>
                  <TableHead className="text-right">ترک صفحه پس از خطا</TableHead>
                  <TableHead className="text-right">علت پرتکرار</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {friction.map((row, idx) => (
                  <TableRow key={`${row.step}-${row.field}-${row.deviceType}-${idx}`}>
                    <TableCell className="font-medium">
                      گام {formatPersianNumber(row.step)} • {row.stepLabel}
                    </TableCell>
                    <TableCell>
                      <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs" dir="ltr">
                        {row.field}
                      </code>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[11px]">
                        {row.deviceType === "mobile"
                          ? "موبایل"
                          : row.deviceType === "desktop"
                          ? "دسکتاپ"
                          : "همه"}
                      </Badge>
                    </TableCell>
                    <TableCell className="tabular-nums font-semibold">
                      {formatPersianNumber(row.errorCount)}
                    </TableCell>
                    <TableCell className="tabular-nums text-destructive font-semibold">
                      {formatPersianNumber(row.abandonCount)} نشست
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {row.topReason || "خطای اعتبارسنجی فرم"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
