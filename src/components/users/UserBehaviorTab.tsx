import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DataTablePagination } from "@/components/ui/data-table-pagination";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Activity,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Globe,
  Link2,
  ListFilter,
  Monitor,
  Search,
  SearchX,
  Smartphone,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  useActivityAnalyticsDashboard,
  useBehaviorUsersSummary,
  useRawActivityExplorer,
  useWebVitalsMonitor,
} from "@/hooks/use-behavior-analytics";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  aggregateCatalogGaps,
  aggregateFunnelFromDailyRows,
  extractReferrerDomain,
  formatShortAnonymousId,
} from "@/lib/behavior-adapters";
import {
  EVENT_TYPE_LABELS,
  classifyUserBehaviorRisk,
  formatMsPersian,
} from "@/lib/behavior-analytics";
import { formatPersianNumber, formatPrice } from "@/lib/format";
import {
  BehaviorDeviceFilter,
  BehaviorRange,
  UserActivityEvent,
  UserBehaviorSegmentFilter,
  UserBehaviorSummary,
} from "@/types/behavior";
import { BehaviorEmptyState } from "@/components/behavior/BehaviorEmptyState";
import { BehaviorGoalsSection } from "@/components/behavior/BehaviorGoalsSection";
import { cn } from "@/lib/utils";

interface UserBehaviorTabProps {
  onSelectUser: (userId: string) => void;
}

const SEGMENT_FILTERS: { key: UserBehaviorSegmentFilter; label: string }[] = [
  { key: "all", label: "همه کاربران" },
  { key: "anonymous_high_intent", label: "مهمانان با قصد خرید بالا" },
  { key: "anonymous_only", label: "فقط مهمان‌ها" },
  { key: "registered_only", label: "کاربران عضو" },
  { key: "high_intent", label: "خریدار / قصد بالا" },
  { key: "cart_abandoner", label: "رهاکننده سبد" },
  { key: "friction_hit", label: "درگیر خطای تسویه" },
  { key: "zero_search", label: "جستجوی بدون نتیجه" },
];

function looksLikeIp(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  return /^(?:\d{1,3}\.){1,3}\d{1,3}$/.test(v) || /^[0-9a-f:]+:[0-9a-f:]*$/i.test(v);
}

function deviceLabel(device?: string): string {
  if (device === "mobile") return "موبایل";
  if (device === "tablet") return "تبلت";
  if (device === "desktop") return "دسکتاپ";
  return "نامشخص";
}

function acquisitionSource(u: Pick<UserBehaviorSummary, "lastUtmSource" | "firstReferrer">): string {
  if (u.lastUtmSource) return u.lastUtmSource;
  const domain = extractReferrerDomain(u.firstReferrer);
  return domain || "مستقیم";
}

function summarizeLiveEvent(ev: UserActivityEvent): string {
  const parts: string[] = [];
  if (ev.productName) parts.push(ev.productName);
  if (ev.categoryName) parts.push(`دسته: ${ev.categoryName}`);
  if (ev.variantName || ev.optionName) {
    parts.push(`تنوع: ${[ev.variantName, ev.optionName].filter(Boolean).join(" / ")}`);
  }
  if (ev.searchQuery) parts.push(`جستجو: «${ev.searchQuery}»`);
  if (ev.filterAttributes) parts.push(`فیلتر: ${ev.filterAttributes}`);
  if (ev.isZeroResult) parts.push("بدون نتیجه (۰ کالا)");
  if (ev.checkoutStep !== undefined) parts.push(`گام ${formatPersianNumber(ev.checkoutStep)}`);
  if (ev.frictionField) parts.push(`فیلد خطا: ${ev.frictionField}`);
  if (ev.promoCode) parts.push(`کد تخفیف: ${ev.promoCode}`);
  if (ev.bannerSlot) parts.push(`بنر (${ev.bannerSlot})`);
  if (ev.amount && ev.amount > 0) parts.push(`مبلغ: ${formatPrice(ev.amount)}`);
  if (ev.dwellMs && ev.dwellMs > 0) parts.push(`ماندگاری: ${formatMsPersian(ev.dwellMs)}`);
  if (ev.lcpMs && ev.lcpMs > 0) parts.push(`LCP: ${formatMsPersian(ev.lcpMs)}`);
  return parts.join(" • ") || ev.path || ev.routeGroup || "—";
}

function formatEventDateTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("fa-IR", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function UserBehaviorTab({ onSelectUser }: UserBehaviorTabProps) {
  const [viewMode, setViewMode] = useState<"users" | "live_feed">("users");
  const [range, setRange] = useState<BehaviorRange>("7d");
  const [segment, setSegment] = useState<UserBehaviorSegmentFilter>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const debouncedSearch = useDebouncedValue(search, 350);

  // Live raw explorer filters
  const [feedEventType, setFeedEventType] = useState<string>("all");
  const [feedDevice, setFeedDevice] = useState<BehaviorDeviceFilter>("all");
  const [feedAnonymousId, setFeedAnonymousId] = useState<string | undefined>(undefined);
  const [feedVisitorQuery, setFeedVisitorQuery] = useState("");
  const debouncedFeedVisitorQuery = useDebouncedValue(feedVisitorQuery, 350);
  const [feedPage, setFeedPage] = useState(1);
  const [feedPageSize, setFeedPageSize] = useState(20);

  // Guest journey slide-over drawer state
  const [selectedGuest, setSelectedGuest] = useState<UserBehaviorSummary | null>(null);
  const [guestEventType, setGuestEventType] = useState<string>("all");
  const [guestPage, setGuestPage] = useState(1);
  const [guestPageSize, setGuestPageSize] = useState(20);
  const [copiedValue, setCopiedValue] = useState<string | null>(null);

  const handleCopy = (val: string, label: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    navigator.clipboard?.writeText(val).then(
      () => {
        setCopiedValue(val);
        toast.success(`${label} کپی شد`);
        window.setTimeout(() => {
          setCopiedValue((prev) => (prev === val ? null : prev));
        }, 1500);
      },
      () => toast.error("کپی انجام نشد"),
    );
  };

  const trimmedFeedQuery = debouncedFeedVisitorQuery.trim();
  const effectiveFeedIp = looksLikeIp(trimmedFeedQuery) ? trimmedFeedQuery : undefined;
  const effectiveFeedAnonymousId =
    feedAnonymousId || (!effectiveFeedIp && trimmedFeedQuery ? trimmedFeedQuery : undefined);

  const { data: usersRes, isLoading, isFetching } = useBehaviorUsersSummary({
    range,
    page,
    pageSize,
    search: debouncedSearch || undefined,
    segment,
    enabled: viewMode === "users",
  });

  const {
    data: rawFeedRes,
    isLoading: feedLoading,
    isFetching: feedFetching,
  } = useRawActivityExplorer(
    {
      range,
      platform: "bazaar-azad",
      eventType: feedEventType === "all" ? undefined : feedEventType,
      deviceType: feedDevice,
      anonymousId: effectiveFeedAnonymousId,
      ipAddress: effectiveFeedIp,
      page: feedPage,
      pageSize: feedPageSize,
    },
    viewMode === "live_feed",
  );

  const selectedGuestId = selectedGuest?.anonymousId || selectedGuest?.userId;
  const {
    data: guestTimelineRes,
    isLoading: guestTimelineLoading,
    isFetching: guestTimelineFetching,
  } = useRawActivityExplorer(
    {
      range,
      platform: "bazaar-azad",
      anonymousId: selectedGuestId,
      eventType: guestEventType === "all" ? undefined : guestEventType,
      page: guestPage,
      pageSize: guestPageSize,
    },
    Boolean(selectedGuest && selectedGuestId),
  );

  // Single unified cached dashboard to feed Goal actuals (0 duplicate rollup queries)
  const { data: dashboardRes } = useActivityAnalyticsDashboard(range);
  const dashboard = dashboardRes?.data;
  const { data: vitalsRes } = useWebVitalsMonitor(range, "all", Boolean(dashboard), dashboard);

  const goalMetrics = useMemo(() => {
    const funnel = dashboard ? aggregateFunnelFromDailyRows(dashboard.funnel ?? [], "all") : null;
    const gaps = dashboard
      ? aggregateCatalogGaps(dashboard.topSearches ?? [], dashboard.zeroResultSearches ?? [])
      : null;
    return {
      funnel_conversion_pct: funnel?.overallConversionPct,
      auth_gate_pass_pct: funnel?.authGatePassPct,
      zero_result_search_pct:
        gaps && gaps.totalSearches > 0 ? gaps.zeroResultSearchRatePct : undefined,
      mobile_p75_lcp_ms:
        vitalsRes?.data?.mobileP75LcpMs && vitalsRes.data.mobileP75LcpMs > 0
          ? vitalsRes.data.mobileP75LcpMs
          : undefined,
    };
  }, [dashboard, vitalsRes?.data]);

  const users = usersRes?.items ?? [];
  const totalCount = usersRes?.totalCount ?? 0;
  const endpointAvailable = usersRes?.endpointAvailable ?? true;

  const feedEvents = rawFeedRes?.items ?? [];
  const feedTotal = rawFeedRes?.totalCount ?? 0;

  return (
    <div className="space-y-5" dir="rtl">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Activity className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold">رصد رفتار و فعالیت کاربران فروشگاه</h3>
            <p className="text-[11px] text-muted-foreground">
              متصل به <code className="font-mono" dir="ltr">/api/Activity</code> (با اتصال تاریخچه مهمان به کاربر و کش ۵ دقیقه‌ای)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
            <button
              type="button"
              onClick={() => setViewMode("users")}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                viewMode === "users"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Users className="h-3.5 w-3.5" />
              کاربران فعال
            </button>
            <button
              type="button"
              onClick={() => setViewMode("live_feed")}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                viewMode === "live_feed"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <ListFilter className="h-3.5 w-3.5" />
              کاوشگر زنده رویدادها
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
            {(["7d", "30d", "90d"] as BehaviorRange[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setRange(r);
                  setPage(1);
                  setFeedPage(1);
                }}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  range === r
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {r === "7d" ? "۷ روز اخیر" : r === "30d" ? "۳۰ روز" : "۹۰ روز"}
              </button>
            ))}
          </div>

          <Button asChild variant="outline" size="sm" className="h-8 gap-1 text-xs">
            <Link to="/analytics/behavior">
              تحلیل ۶گانه قیف و عملکرد
              <ArrowLeft className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </div>

      {/* KPI Goals Strip */}
      <BehaviorGoalsSection range={range} metrics={goalMetrics} />

      {viewMode === "users" ? (
        /* Per-User Behavior Table */
        <Card className="border-border/70 shadow-sm">
          <CardHeader className="pb-3 space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">جدول فعالیت و شاخص‌های هر کاربر</CardTitle>
                <CardDescription className="text-xs">
                  روی هر کاربر عضو کلیک کنید تا خط زمانی کامل (شامل تاریخچه قبل از ورود) باز شود؛ روی مهمان‌ها کلیک کنید تا مسیر کامل بازدید (IP، مرورگر، مبدا و رویدادها) نمایش داده شود
                </CardDescription>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="جستجوی نام، موبایل، IP یا شناسه..."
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
              {SEGMENT_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => {
                    setSegment(f.key);
                    setPage(1);
                  }}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                    segment === f.key
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:bg-muted/60",
                  )}
                >
                  {f.label}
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
            ) : users.length === 0 ? (
              <BehaviorEmptyState
                endpoint="/api/Activity"
                endpointAvailable={endpointAvailable}
                emptyText="فعالیت رفتاری برای کاربران در این بازه و فیلتر یافت نشد."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40">
                      <TableHead className="text-right">کاربر و دستگاه</TableHead>
                      <TableHead className="text-right">نشست / بازدید کالا</TableHead>
                      <TableHead className="text-right">سبد / خرید (تبدیل)</TableHead>
                      <TableHead className="text-right">اصطکاک / جستجوی ۰</TableHead>
                      <TableHead className="text-right">مجموع خرید</TableHead>
                      <TableHead className="text-right">وضعیت رفتاری</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users.map((u) => {
                      const risk = classifyUserBehaviorRisk(u);
                      const ipValue = u.lastIpAddress || u.lastIpMasked;
                      const sourceLabel = acquisitionSource(u);
                      const landingTooltip = [
                        u.firstReferrer ? `مبدا: ${u.firstReferrer}` : undefined,
                        u.firstLandingPath ? `صفحه فرود: ${u.firstLandingPath}` : undefined,
                      ]
                        .filter(Boolean)
                        .join(" • ");

                      return (
                        <TableRow
                          key={`${u.isAnonymous ? "anon" : "user"}-${u.userId}`}
                          onClick={() => {
                            if (u.isAnonymous) {
                              setSelectedGuest(u);
                              setGuestEventType("all");
                              setGuestPage(1);
                            } else {
                              onSelectUser(u.userId);
                            }
                          }}
                          className="cursor-pointer transition-colors hover:bg-muted/40"
                        >
                          <TableCell className="min-w-[260px]">
                            {u.isAnonymous ? (
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge variant="secondary" className="text-[10px]">
                                    مهمان
                                  </Badge>
                                  <span className="font-mono text-xs font-medium" dir="ltr">
                                    {formatShortAnonymousId(u.anonymousId || u.userId)}
                                  </span>
                                  {ipValue && (
                                    <button
                                      type="button"
                                      onClick={(e) => handleCopy(ipValue, "IP", e)}
                                      className="inline-flex items-center gap-1 rounded border bg-muted/50 px-1.5 py-0.5 font-mono text-[10px] text-foreground hover:bg-accent transition-colors"
                                      dir="ltr"
                                      title="کپی آدرس IP"
                                    >
                                      {ipValue}
                                      {copiedValue === ipValue ? (
                                        <Check className="h-2.5 w-2.5 text-success" />
                                      ) : (
                                        <Copy className="h-2.5 w-2.5 opacity-60" />
                                      )}
                                    </button>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                                  <span className="inline-flex items-center gap-1">
                                    {u.primaryDevice === "mobile" ? (
                                      <Smartphone className="h-3 w-3" />
                                    ) : (
                                      <Monitor className="h-3 w-3" />
                                    )}
                                    {deviceLabel(u.primaryDevice)}
                                    {u.userAgentFamily ? ` • ${u.userAgentFamily}` : ""}
                                  </span>
                                  <span
                                    className="inline-flex items-center gap-1 rounded bg-muted/60 px-1.5 py-0.5 text-[10px]"
                                    title={landingTooltip || undefined}
                                    dir={sourceLabel === "مستقیم" ? "rtl" : "ltr"}
                                  >
                                    <Globe className="h-2.5 w-2.5 opacity-70" />
                                    {sourceLabel}
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="flex flex-wrap items-center gap-1.5 font-medium text-sm">
                                  <span>{u.fullName || u.username || `کاربر #${u.userId}`}</span>
                                  {u.isStitchedFromAnonymous && (
                                    <Badge
                                      variant="outline"
                                      className="gap-1 text-[10px] font-normal border-primary/25 bg-primary/5 text-primary"
                                    >
                                      <Link2 className="h-2.5 w-2.5" />
                                      دارای سابقه مهمان متصل‌شده
                                    </Badge>
                                  )}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                  {u.primaryDevice === "mobile" ? (
                                    <Smartphone className="h-3 w-3" />
                                  ) : (
                                    <Monitor className="h-3 w-3" />
                                  )}
                                  <span dir="ltr">{u.phoneNumber || u.userId}</span>
                                  {u.userAgentFamily && <span>• {u.userAgentFamily}</span>}
                                  {u.lastUtmSource && <span dir="ltr">• {u.lastUtmSource}</span>}
                                </div>
                              </>
                            )}
                          </TableCell>
                          <TableCell className="tabular-nums text-xs">
                            {formatPersianNumber(u.sessionCount)} نشست •{" "}
                            {formatPersianNumber(u.productViews)} بازدید
                            <div className="text-[10px] text-muted-foreground">
                              {formatPersianNumber(u.totalEvents)} رویداد ثبت‌شده
                            </div>
                          </TableCell>
                          <TableCell className="tabular-nums text-xs">
                            <span className="font-semibold">
                              {formatPersianNumber(u.addToCartCount)} /{" "}
                              {formatPersianNumber(u.purchaseCount)}
                            </span>{" "}
                            <span className="text-muted-foreground">
                              ({u.conversionRatePct.toLocaleString("fa-IR", { maximumFractionDigits: 1 })}٪)
                            </span>
                          </TableCell>
                          <TableCell className="tabular-nums text-xs">
                            <span
                              className={
                                u.checkoutFrictionCount > 0 ? "text-destructive font-semibold" : ""
                              }
                            >
                              {formatPersianNumber(u.checkoutFrictionCount)} خطا
                            </span>
                            {" • "}
                            <span
                              className={
                                u.zeroResultSearches > 0 ? "text-warning font-semibold" : ""
                              }
                            >
                              {formatPersianNumber(u.zeroResultSearches)} جستجوی ۰
                            </span>
                          </TableCell>
                          <TableCell className="tabular-nums font-medium">
                            {u.totalRevenue > 0 ? formatPrice(u.totalRevenue) : "—"}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[11px]",
                                risk.risk === "high"
                                  ? "bg-destructive/10 text-destructive border-destructive/25"
                                  : risk.risk === "medium"
                                  ? "bg-warning/15 text-warning border-warning/30"
                                  : "bg-success/10 text-success border-success/25",
                              )}
                            >
                              {risk.label}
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
      ) : (
        /* Live Server-Paginated Event Explorer backed directly by GET /api/Activity */
        <Card className="border-border/70 shadow-sm">
          <CardHeader className="pb-3 space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  کاوشگر زنده رویدادهای فروشگاه (صفحه‌بندی سرور ۲۰تایی)
                </CardTitle>
                <CardDescription className="text-xs">
                  مشاهده مستقیم رویدادهای ذخیره‌شده در <code className="font-mono" dir="ltr">GET /api/Activity</code> با فیلتر نوع رویداد و دستگاه
                </CardDescription>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-52">
                  <Search className="absolute right-2.5 top-2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="فیلتر IP یا anonymousId..."
                    value={feedVisitorQuery}
                    onChange={(e) => {
                      setFeedVisitorQuery(e.target.value);
                      if (feedAnonymousId) setFeedAnonymousId(undefined);
                      setFeedPage(1);
                    }}
                    className="h-8 pr-8 text-xs"
                  />
                </div>

                <Select
                  value={feedEventType}
                  onValueChange={(v) => {
                    setFeedEventType(v);
                    setFeedPage(1);
                  }}
                >
                  <SelectTrigger className="h-8 w-44 text-xs">
                    <SelectValue placeholder="همه رویدادها" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">همه رویدادها</SelectItem>
                    <SelectItem value="product_view">مشاهده صفحه محصول</SelectItem>
                    <SelectItem value="product_click">کلیک روی محصول</SelectItem>
                    <SelectItem value="product_variant_select">انتخاب تنوع محصول</SelectItem>
                    <SelectItem value="add_to_cart">افزودن به سبد خرید</SelectItem>
                    <SelectItem value="remove_from_cart">حذف از سبد خرید</SelectItem>
                    <SelectItem value="checkout_step">مرحله تسویه حساب</SelectItem>
                    <SelectItem value="checkout_friction">خطای تسویه</SelectItem>
                    <SelectItem value="purchase">خرید موفق</SelectItem>
                    <SelectItem value="search_performed">جستجو</SelectItem>
                    <SelectItem value="filter_applied">اعمال فیلتر</SelectItem>
                    <SelectItem value="banner_click">کلیک بنر</SelectItem>
                    <SelectItem value="promo_code_attempt">کد تخفیف</SelectItem>
                    <SelectItem value="web_vitals">سرعت صفحه (Web Vitals)</SelectItem>
                  </SelectContent>
                </Select>

                <Select
                  value={feedDevice}
                  onValueChange={(v) => {
                    setFeedDevice(v as BehaviorDeviceFilter);
                    setFeedPage(1);
                  }}
                >
                  <SelectTrigger className="h-8 w-32 text-xs">
                    <SelectValue placeholder="دستگاه" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">همه دستگاه‌ها</SelectItem>
                    <SelectItem value="mobile">موبایل</SelectItem>
                    <SelectItem value="desktop">دسکتاپ</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {(feedAnonymousId || effectiveFeedIp) && (
              <div className="flex flex-wrap items-center gap-2">
                {feedAnonymousId && (
                  <Badge variant="secondary" className="gap-1.5 text-xs" dir="ltr">
                    anonymousId: {feedAnonymousId}
                    <button
                      type="button"
                      onClick={() => {
                        setFeedAnonymousId(undefined);
                        setFeedPage(1);
                      }}
                      className="rounded-full hover:bg-muted p-0.5"
                      aria-label="حذف فیلتر مهمان"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
                {effectiveFeedIp && (
                  <Badge variant="secondary" className="gap-1.5 text-xs font-mono" dir="ltr">
                    IP: {effectiveFeedIp}
                    <button
                      type="button"
                      onClick={() => {
                        setFeedVisitorQuery("");
                        setFeedPage(1);
                      }}
                      className="rounded-full hover:bg-muted p-0.5"
                      aria-label="حذف فیلتر IP"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
              </div>
            )}
          </CardHeader>

          <CardContent className="space-y-3">
            {feedLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 rounded-lg" />
                ))}
              </div>
            ) : feedEvents.length === 0 ? (
              <BehaviorEmptyState
                endpoint="/api/Activity"
                endpointAvailable={rawFeedRes?.endpointAvailable ?? true}
                emptyText="رویدادی با فیلترهای انتخاب‌شده یافت نشد."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40">
                      <TableHead className="text-right">رویداد</TableHead>
                      <TableHead className="text-right">کاربر / نشست</TableHead>
                      <TableHead className="text-right">جزئیات و مسیر</TableHead>
                      <TableHead className="text-right">دستگاه / UTM</TableHead>
                      <TableHead className="text-right">زمان</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {feedEvents.map((ev) => {
                      const isAlert = ev.eventType === "checkout_friction" || ev.isZeroResult;
                      const isPositive =
                        ev.eventType === "purchase" || ev.eventType === "add_to_cart";
                      return (
                        <TableRow key={ev.id}>
                          <TableCell>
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
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="space-y-0.5">
                              {ev.userId ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectUser(ev.userId!)}
                                  className="font-medium text-primary hover:underline"
                                >
                                  کاربر #{ev.userId}
                                </button>
                              ) : ev.anonymousId ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFeedVisitorQuery("");
                                    setFeedAnonymousId(ev.anonymousId);
                                    setFeedPage(1);
                                  }}
                                  className="inline-flex items-center gap-1 rounded border bg-muted/50 px-1.5 py-0.5 font-mono text-[10px] text-foreground hover:bg-primary/10 hover:text-primary transition-colors"
                                  dir="ltr"
                                  title="فیلتر کاوشگر بر اساس این مهمان"
                                >
                                  <span>مهمان {formatShortAnonymousId(ev.anonymousId)}</span>
                                </button>
                              ) : (
                                <span className="text-muted-foreground">مهمان —</span>
                              )}
                              {(ev.ipAddress || ev.ipMasked) && (
                                <div className="font-mono text-[10px] text-muted-foreground" dir="ltr">
                                  {ev.ipAddress || ev.ipMasked}
                                </div>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="max-w-md text-xs text-muted-foreground">
                            <div className="truncate">{summarizeLiveEvent(ev)}</div>
                            {ev.path && (
                              <div className="truncate text-[10px] opacity-75" dir="ltr">
                                {ev.path}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-xs">
                            <div>
                              {deviceLabel(ev.deviceType)}
                              {ev.userAgentFamily ? (
                                <span className="text-[10px] text-muted-foreground">
                                  {" "}
                                  • {ev.userAgentFamily}
                                </span>
                              ) : null}
                            </div>
                            {ev.utmSource && (
                              <div className="text-[10px] text-muted-foreground" dir="ltr">
                                {ev.utmSource}
                                {ev.utmCampaign ? ` / ${ev.utmCampaign}` : ""}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="tabular-nums text-[11px] text-muted-foreground whitespace-nowrap">
                            {formatEventDateTime(ev.timestamp)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            {feedTotal > 0 && (
              <DataTablePagination
                pageIndex={feedPage}
                pageSize={feedPageSize}
                totalCount={feedTotal}
                pageSizeOptions={[10, 20, 50]}
                onPageChange={setFeedPage}
                onPageSizeChange={(s) => {
                  setFeedPageSize(s);
                  setFeedPage(1);
                }}
                isLoading={feedFetching}
              />
            )}
          </CardContent>
        </Card>
      )}

      {/* Slide-over Guest Journey Drawer */}
      <Sheet
        open={Boolean(selectedGuest)}
        onOpenChange={(open) => {
          if (!open) setSelectedGuest(null);
        }}
      >
        <SheetContent side="left" className="w-full sm:max-w-2xl overflow-y-auto" dir="rtl">
          {selectedGuest && (() => {
            const guestId = selectedGuest.anonymousId || selectedGuest.userId;
            const guestIp = selectedGuest.lastIpAddress || selectedGuest.lastIpMasked;
            const guestSource = acquisitionSource(selectedGuest);
            const guestEvents = guestTimelineRes?.items ?? [];
            const guestTotal = guestTimelineRes?.totalCount ?? 0;

            return (
              <div className="space-y-5">
                <SheetHeader className="text-right space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 pl-6">
                    <SheetTitle className="flex items-center gap-2 text-base">
                      <Badge variant="secondary">مهمان</Badge>
                      <span className="font-mono text-sm" dir="ltr">
                        {formatShortAnonymousId(guestId)}
                      </span>
                    </SheetTitle>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 text-xs"
                      onClick={() => {
                        setFeedVisitorQuery("");
                        setFeedAnonymousId(guestId);
                        setFeedPage(1);
                        setViewMode("live_feed");
                        setSelectedGuest(null);
                      }}
                    >
                      <ListFilter className="h-3.5 w-3.5" />
                      مشاهده در کاوشگر زنده
                    </Button>
                  </div>
                  <SheetDescription className="text-xs flex flex-wrap items-center gap-2">
                    <span className="font-mono" dir="ltr">{guestId}</span>
                    <button
                      type="button"
                      onClick={(e) => handleCopy(guestId, "شناسه مهمان", e)}
                      className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] hover:bg-accent"
                    >
                      {copiedValue === guestId ? <Check className="h-2.5 w-2.5 text-success" /> : <Copy className="h-2.5 w-2.5" />}
                      کپی شناسه
                    </button>
                  </SheetDescription>
                </SheetHeader>

                {/* Guest Profile Summary Card */}
                <Card className="p-4 space-y-3 bg-muted/20 shadow-none">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div className="rounded-lg border bg-card p-2">
                      <div className="text-[10px] text-muted-foreground">نشست‌ها</div>
                      <div className="text-base font-bold tabular-nums">
                        {formatPersianNumber(selectedGuest.sessionCount)}
                      </div>
                    </div>
                    <div className="rounded-lg border bg-card p-2">
                      <div className="text-[10px] text-muted-foreground">بازدید کالا</div>
                      <div className="text-base font-bold tabular-nums">
                        {formatPersianNumber(selectedGuest.productViews)}
                      </div>
                    </div>
                    <div className="rounded-lg border bg-card p-2">
                      <div className="text-[10px] text-muted-foreground">افزودن به سبد</div>
                      <div className="text-base font-bold tabular-nums text-primary">
                        {formatPersianNumber(selectedGuest.addToCartCount)}
                      </div>
                    </div>
                    <div className="rounded-lg border bg-card p-2">
                      <div className="text-[10px] text-muted-foreground">شروع تسویه</div>
                      <div className="text-base font-bold tabular-nums text-success">
                        {formatPersianNumber(selectedGuest.checkoutStartCount)}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-1">
                    <div className="flex items-center justify-between gap-2 rounded-md border bg-card px-2.5 py-1.5">
                      <span className="text-muted-foreground">IP بازدیدکننده</span>
                      {guestIp ? (
                        <button
                          type="button"
                          onClick={(e) => handleCopy(guestIp, "IP", e)}
                          className="inline-flex items-center gap-1 font-mono hover:text-primary"
                          dir="ltr"
                        >
                          {guestIp}
                          {copiedValue === guestIp ? (
                            <Check className="h-3 w-3 text-success" />
                          ) : (
                            <Copy className="h-3 w-3 opacity-60" />
                          )}
                        </button>
                      ) : (
                        <span>—</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-md border bg-card px-2.5 py-1.5">
                      <span className="text-muted-foreground">مرورگر / سیستم‌عامل</span>
                      <span className="truncate font-medium" dir="ltr">
                        {selectedGuest.userAgentFamily || deviceLabel(selectedGuest.primaryDevice)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-md border bg-card px-2.5 py-1.5">
                      <span className="text-muted-foreground">ابعاد صفحه (Viewport)</span>
                      <span className="font-mono" dir="ltr">
                        {selectedGuest.viewport || "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-md border bg-card px-2.5 py-1.5">
                      <span className="text-muted-foreground">منبع ورود</span>
                      <span
                        className="truncate font-medium"
                        dir={guestSource === "مستقیم" ? "rtl" : "ltr"}
                        title={selectedGuest.firstReferrer || undefined}
                      >
                        {guestSource}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-md border bg-card px-2.5 py-1.5 sm:col-span-2">
                      <span className="text-muted-foreground shrink-0">صفحه فرود</span>
                      <span className="font-mono text-[11px] truncate" dir="ltr">
                        {selectedGuest.firstLandingPath || "—"}
                      </span>
                    </div>
                    {selectedGuest.lastPath && (
                      <div className="flex items-center justify-between gap-2 rounded-md border bg-card px-2.5 py-1.5 sm:col-span-2">
                        <span className="text-muted-foreground shrink-0">آخرین صفحه</span>
                        <span className="font-mono text-[11px] truncate" dir="ltr">
                          {selectedGuest.lastPath}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 rounded-md border bg-card px-2.5 py-1.5">
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <Clock className="h-3 w-3" /> اولین بازدید
                      </span>
                      <span className="tabular-nums">
                        {selectedGuest.firstSeenAt ? formatEventDateTime(selectedGuest.firstSeenAt) : "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-md border bg-card px-2.5 py-1.5">
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <Clock className="h-3 w-3" /> آخرین بازدید
                      </span>
                      <span className="tabular-nums">
                        {selectedGuest.lastActiveAt ? formatEventDateTime(selectedGuest.lastActiveAt) : "—"}
                      </span>
                    </div>
                  </div>
                </Card>

                {/* Guest Paginated Timeline */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-sm font-semibold">
                      <Activity className="h-4 w-4 text-primary" />
                      مسیر رویدادهای مهمان
                      <Badge variant="outline" className="text-[10px] tabular-nums">
                        {formatPersianNumber(guestTotal)}
                      </Badge>
                    </div>
                    <Select
                      value={guestEventType}
                      onValueChange={(v) => {
                        setGuestEventType(v);
                        setGuestPage(1);
                      }}
                    >
                      <SelectTrigger className="h-8 w-40 text-xs">
                        <SelectValue placeholder="همه رویدادها" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">همه رویدادها</SelectItem>
                        <SelectItem value="page_view">بازدید صفحه</SelectItem>
                        <SelectItem value="product_view">مشاهده محصول</SelectItem>
                        <SelectItem value="product_click">کلیک روی محصول</SelectItem>
                        <SelectItem value="add_to_cart">افزودن به سبد</SelectItem>
                        <SelectItem value="checkout_step">تسویه حساب</SelectItem>
                        <SelectItem value="checkout_friction">خطای تسویه</SelectItem>
                        <SelectItem value="search_performed">جستجو</SelectItem>
                        <SelectItem value="banner_click">کلیک بنر</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {guestTimelineLoading ? (
                    <div className="space-y-2">
                      {Array.from({ length: 4 }).map((_, i) => (
                        <Skeleton key={i} className="h-14 rounded-lg" />
                      ))}
                    </div>
                  ) : guestEvents.length === 0 ? (
                    <BehaviorEmptyState
                      endpoint={`/api/Activity?anonymousId=${guestId}`}
                      endpointAvailable={guestTimelineRes?.endpointAvailable ?? true}
                      emptyText="رویدادی برای این مهمان در بازه انتخاب‌شده ثبت نشده است."
                    />
                  ) : (
                    <div className="space-y-2">
                      {guestEvents.map((ev) => {
                        const isAlert = ev.eventType === "checkout_friction" || ev.isZeroResult;
                        const isPositive = ev.eventType === "purchase" || ev.eventType === "add_to_cart";
                        return (
                          <div
                            key={ev.id}
                            className="flex flex-col gap-1 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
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
                                {ev.utmSource && (
                                  <span className="text-[10px] text-muted-foreground" dir="ltr">
                                    {ev.utmSource}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-muted-foreground break-words">
                                {summarizeLiveEvent(ev)}
                              </p>
                              {ev.path && (
                                <p className="font-mono text-[10px] text-muted-foreground/80 truncate" dir="ltr">
                                  {ev.path}
                                </p>
                              )}
                            </div>
                            <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                              {formatEventDateTime(ev.timestamp)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {guestTotal > 0 && (
                    <DataTablePagination
                      pageIndex={guestPage}
                      pageSize={guestPageSize}
                      totalCount={guestTotal}
                      pageSizeOptions={[10, 20, 50]}
                      onPageChange={setGuestPage}
                      onPageSizeChange={(s) => {
                        setGuestPageSize(s);
                        setGuestPage(1);
                      }}
                      isLoading={guestTimelineFetching}
                    />
                  )}
                </div>
              </div>
            );
          })()}
        </SheetContent>
      </Sheet>
    </div>
  );
}
