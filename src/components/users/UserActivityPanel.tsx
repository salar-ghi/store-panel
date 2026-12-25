import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTablePagination } from "@/components/ui/data-table-pagination";
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  Eye,
  Globe,
  Link2,
  Monitor,
  SearchX,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
} from "lucide-react";
import { toast } from "sonner";
import {
  useUserActivityTimeline,
  useUserProfileBehavior,
} from "@/hooks/use-behavior-analytics";
import { extractReferrerDomain } from "@/lib/behavior-adapters";
import {
  EVENT_TYPE_LABELS,
  classifyUserBehaviorRisk,
  formatMsPersian,
} from "@/lib/behavior-analytics";
import { formatPersianNumber, formatPrice } from "@/lib/format";
import { BehaviorRange, UserActivityEvent } from "@/types/behavior";
import { BehaviorEmptyState } from "@/components/behavior/BehaviorEmptyState";
import { BehaviorGoalsSection } from "@/components/behavior/BehaviorGoalsSection";
import { cn } from "@/lib/utils";

interface UserActivityPanelProps {
  userId: string;
  mode?: "activity" | "goals";
}

function eventDetailSummary(ev: UserActivityEvent): string {
  const parts: string[] = [];
  if (ev.productName) parts.push(`محصول: ${ev.productName}`);
  if (ev.categoryName) parts.push(`دسته: ${ev.categoryName}`);
  if (ev.brand) parts.push(`برند: ${ev.brand}`);
  if (ev.variantName || ev.optionName) {
    parts.push(`تنوع: ${[ev.variantName, ev.optionName].filter(Boolean).join(" / ")}`);
  }
  if (ev.searchQuery) parts.push(`جستجو: «${ev.searchQuery}»`);
  if (ev.filterAttributes) parts.push(`فیلتر: ${ev.filterAttributes}`);
  if (ev.isZeroResult) parts.push("بدون نتیجه (۰ کالا)");
  if (ev.inStock === false) parts.push("ناموجود");
  if (ev.checkoutStep !== undefined) {
    parts.push(
      ev.stepLabel
        ? `گام ${formatPersianNumber(ev.checkoutStep)} (${ev.stepLabel})`
        : `مرحله ${formatPersianNumber(ev.checkoutStep)}`,
    );
  }
  if (ev.frictionField) parts.push(`فیلد خطا: ${ev.frictionField}`);
  if (ev.promoCode) {
    parts.push(
      `کد تخفیف ${ev.promoCode}${
        ev.promoSuccess !== undefined ? ` (${ev.promoSuccess ? "موفق" : "ناموفق"})` : ""
      }`,
    );
  }
  if (ev.bannerSlot) parts.push(`بنر: ${ev.bannerSlot}`);
  if (ev.pricingStrategy) parts.push(`استراتژی قیمت: ${ev.pricingStrategy}`);
  if (ev.amount && ev.amount > 0) parts.push(`مبلغ: ${formatPrice(ev.amount)}`);
  if (ev.dwellMs && ev.dwellMs > 0) parts.push(`ماندگاری: ${formatMsPersian(ev.dwellMs)}`);
  if (ev.scrollBucket !== undefined) parts.push(`اسکرول: ${formatPersianNumber(ev.scrollBucket)}٪`);
  if (ev.lcpMs && ev.lcpMs > 0) parts.push(`LCP: ${formatMsPersian(ev.lcpMs)}`);
  return parts.join(" • ") || ev.path || ev.routeGroup || "—";
}

function formatEventTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("fa-IR", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function UserActivityPanel({
  userId,
  mode = "activity",
}: UserActivityPanelProps) {
  const [range, setRange] = useState<BehaviorRange>("7d");
  const [eventType, setEventType] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [copiedIp, setCopiedIp] = useState(false);

  const handleCopyIp = (ip: string) => {
    navigator.clipboard?.writeText(ip).then(
      () => {
        setCopiedIp(true);
        toast.success("IP کپی شد");
        window.setTimeout(() => setCopiedIp(false), 1500);
      },
      () => toast.error("کپی انجام نشد"),
    );
  };

  const { data: summaryRes, isLoading: summaryLoading } = useUserProfileBehavior(
    userId,
    range,
  );
  const { data: eventsRes, isLoading: eventsLoading, isFetching } = useUserActivityTimeline({
    userId,
    range,
    page,
    pageSize,
    eventType: eventType === "all" ? undefined : eventType,
    enabled: mode === "activity",
  });

  const summary = summaryRes?.data;
  const riskInfo = summary ? classifyUserBehaviorRisk(summary) : null;
  const events = eventsRes?.items ?? [];
  const totalCount = eventsRes?.totalCount ?? 0;

  return (
    <div className="space-y-4" dir="rtl">
      {/* Range & Event Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
          {(["7d", "30d", "90d"] as BehaviorRange[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setRange(r);
                setPage(1);
              }}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                range === r
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {r === "7d" ? "۷ روزه" : r === "30d" ? "۳۰ روزه" : "۹۰ روزه"}
            </button>
          ))}
        </div>

        {mode === "activity" && (
          <Select
            value={eventType}
            onValueChange={(v) => {
              setEventType(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-8 w-44 text-xs">
              <SelectValue placeholder="همه رویدادها" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه رویدادها</SelectItem>
              <SelectItem value="product_view">مشاهده محصول</SelectItem>
              <SelectItem value="product_click">کلیک روی محصول</SelectItem>
              <SelectItem value="product_quick_view">نمای سریع محصول</SelectItem>
              <SelectItem value="product_variant_select">انتخاب تنوع</SelectItem>
              <SelectItem value="product_engagement">تعامل صفحه محصول</SelectItem>
              <SelectItem value="add_to_cart">افزودن به سبد</SelectItem>
              <SelectItem value="remove_from_cart">حذف از سبد</SelectItem>
              <SelectItem value="cart_view">مشاهده سبد خرید</SelectItem>
              <SelectItem value="checkout_step">مراحل تسویه</SelectItem>
              <SelectItem value="checkout_friction">خطا و اصطکاک تسویه</SelectItem>
              <SelectItem value="purchase">خرید موفق</SelectItem>
              <SelectItem value="search_performed">جستجو</SelectItem>
              <SelectItem value="filter_applied">فیلتر</SelectItem>
              <SelectItem value="banner_click">کلیک بنر</SelectItem>
              <SelectItem value="promo_code_attempt">کد تخفیف</SelectItem>
              <SelectItem value="web_vitals">سرعت صفحه</SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>

      {/* User Behavior KPI Strip */}
      {summaryLoading ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-[74px] rounded-xl" />
          ))}
        </div>
      ) : summary ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <Card className="p-3 shadow-none">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>نشست / بازدید</span>
                <Eye className="h-3.5 w-3.5 text-primary" />
              </div>
              <div className="mt-1 text-base font-bold tabular-nums">
                {formatPersianNumber(summary.sessionCount)} /{" "}
                {formatPersianNumber(summary.productViews)}
              </div>
            </Card>
            <Card className="p-3 shadow-none">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>سبد / خرید</span>
                <ShoppingCart className="h-3.5 w-3.5 text-success" />
              </div>
              <div className="mt-1 text-base font-bold tabular-nums">
                {formatPersianNumber(summary.addToCartCount)} /{" "}
                {formatPersianNumber(summary.purchaseCount)}
              </div>
            </Card>
            <Card className="p-3 shadow-none">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>نرخ تبدیل کاربر</span>
                <ShoppingBag className="h-3.5 w-3.5 text-primary" />
              </div>
              <div className="mt-1 text-base font-bold tabular-nums text-primary">
                {summary.conversionRatePct.toLocaleString("fa-IR", {
                  maximumFractionDigits: 1,
                })}
                ٪
              </div>
            </Card>
            <Card className="p-3 shadow-none">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>اصطکاک / جستجوی ۰</span>
                <AlertTriangle className="h-3.5 w-3.5 text-warning" />
              </div>
              <div className="mt-1 text-base font-bold tabular-nums">
                {formatPersianNumber(summary.checkoutFrictionCount)} /{" "}
                {formatPersianNumber(summary.zeroResultSearches)}
              </div>
            </Card>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/25 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="gap-1">
                {summary.primaryDevice === "mobile" ? (
                  <Smartphone className="h-3 w-3" />
                ) : (
                  <Monitor className="h-3 w-3" />
                )}
                {summary.primaryDevice === "mobile"
                  ? "عمدتاً موبایل"
                  : summary.primaryDevice === "desktop"
                  ? "عمدتاً دسکتاپ"
                  : summary.primaryDevice === "tablet"
                  ? "عمدتاً تبلت"
                  : "دستگاه نامشخص"}
                {summary.userAgentFamily ? ` • ${summary.userAgentFamily}` : ""}
              </Badge>
              {(summary.lastIpAddress || summary.lastIpMasked) && (() => {
                const ipVal = (summary.lastIpAddress || summary.lastIpMasked)!;
                return (
                  <button
                    type="button"
                    onClick={() => handleCopyIp(ipVal)}
                    className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-0.5 font-mono text-[11px] hover:bg-accent transition-colors"
                    dir="ltr"
                    title="کپی آدرس IP"
                  >
                    {ipVal}
                    {copiedIp ? (
                      <Check className="h-3 w-3 text-success" />
                    ) : (
                      <Copy className="h-3 w-3 opacity-60" />
                    )}
                  </button>
                );
              })()}
              {summary.firstReferrer && (
                <Badge
                  variant="outline"
                  className="gap-1 text-[11px]"
                  dir="ltr"
                  title={
                    [
                      summary.firstReferrer,
                      summary.firstLandingPath ? `Landing: ${summary.firstLandingPath}` : undefined,
                    ]
                      .filter(Boolean)
                      .join(" • ")
                  }
                >
                  <Globe className="h-3 w-3 opacity-70" />
                  {extractReferrerDomain(summary.firstReferrer) || summary.firstReferrer}
                </Badge>
              )}
              {summary.isStitchedFromAnonymous && (
                <Badge
                  variant="outline"
                  className="gap-1 text-[11px] border-primary/25 bg-primary/5 text-primary"
                >
                  <Link2 className="h-3 w-3" />
                  دارای سابقه مهمان متصل‌شده
                </Badge>
              )}
              {summary.lastUtmSource && (
                <Badge variant="secondary" dir="ltr" className="text-[11px]">
                  UTM: {summary.lastUtmSource}
                  {summary.lastUtmCampaign ? ` / ${summary.lastUtmCampaign}` : ""}
                </Badge>
              )}
              {summary.totalRevenue > 0 && (
                <Badge variant="outline" className="text-[11px] text-success border-success/30">
                  خرید کل: {formatPrice(summary.totalRevenue)}
                </Badge>
              )}
            </div>
            {riskInfo && (
              <Badge
                variant="outline"
                className={cn(
                  "text-[11px]",
                  riskInfo.risk === "high"
                    ? "bg-destructive/10 text-destructive border-destructive/25"
                    : riskInfo.risk === "medium"
                    ? "bg-warning/15 text-warning border-warning/30"
                    : "bg-success/10 text-success border-success/25",
                )}
              >
                {riskInfo.label}
              </Badge>
            )}
          </div>
        </div>
      ) : null}

      {mode === "goals" ? (
        <BehaviorGoalsSection
          userId={userId}
          range={range}
          compact
          metrics={{
            user_conversion_pct: summary?.conversionRatePct,
            pdp_to_cart_pct:
              summary && summary.productViews > 0
                ? (summary.addToCartCount / summary.productViews) * 100
                : undefined,
            mobile_p75_lcp_ms: summary?.avgLcpMs,
          }}
        />
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5 font-medium text-foreground">
              <Activity className="h-3.5 w-3.5 text-primary" />
              خط زمانی رویدادهای کاربر (شامل تاریخچه متصل‌شده قبل از ورود)
            </span>
            <span className="tabular-nums">{formatPersianNumber(totalCount)} رویداد</span>
          </div>

          {eventsLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-14 rounded-lg" />
              ))}
            </div>
          ) : events.length === 0 ? (
            <BehaviorEmptyState
              endpoint={`/api/Activity?userId=${userId}&includeStitchedAnonymous=true`}
              endpointAvailable={eventsRes?.endpointAvailable ?? true}
              emptyText="فعالیتی برای این کاربر در بازه انتخاب‌شده ثبت نشده است."
            />
          ) : (
            <div className="space-y-2">
              {events.map((ev) => {
                const isAlert =
                  ev.eventType === "checkout_friction" || ev.isZeroResult;
                const isPositive =
                  ev.eventType === "purchase" || ev.eventType === "add_to_cart";
                const isStitchedPreLogin =
                  ev.isStitchedFromAnonymous === true || (!ev.userId && Boolean(ev.anonymousId));

                return (
                  <div
                    key={ev.id}
                    className={cn(
                      "flex flex-col gap-1.5 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:justify-between",
                      isStitchedPreLogin ? "border-primary/30 bg-primary/[0.02]" : "border-border/70",
                    )}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px]",
                            isAlert
                              ? "bg-destructive/10 text-destructive border-destructive/25"
                              : isPositive
                              ? "bg-success/10 text-success border-success/25"
                              : "bg-muted text-foreground",
                          )}
                        >
                          {ev.isZeroResult && <SearchX className="ml-1 h-3 w-3" />}
                          {EVENT_TYPE_LABELS[ev.eventType] ?? ev.eventType}
                        </Badge>
                        {isStitchedPreLogin && (
                          <Badge
                            variant="outline"
                            className="gap-1 text-[10px] border-primary/25 bg-primary/5 text-primary"
                          >
                            <Link2 className="h-2.5 w-2.5" />
                            پیش از ورود
                          </Badge>
                        )}
                        {ev.deviceType && ev.deviceType !== "unknown" && (
                          <span className="text-[10px] text-muted-foreground">
                            {ev.deviceType === "mobile"
                              ? "موبایل"
                              : ev.deviceType === "tablet"
                              ? "تبلت"
                              : "دسکتاپ"}
                            {ev.userAgentFamily ? ` (${ev.userAgentFamily})` : ""}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {eventDetailSummary(ev)}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                      {formatEventTime(ev.timestamp)}
                    </span>
                  </div>
                );
              })}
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
        </div>
      )}
    </div>
  );
}
