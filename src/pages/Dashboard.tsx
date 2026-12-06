import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  DollarSign,
  ShoppingCart,
  Users,
  TrendingUp,
  Percent,
  RotateCcw,
  RefreshCw,
  AlertCircle,
  Sparkles,
  Plus,
  Image as ImageIcon,
  Tag,
  ClipboardList,
} from "lucide-react";
import {
  TimeRangeFilter,
  TimeRange,
  CategoryFilter,
  KPICard,
  SalesOverviewChart,
  CategoryDistributionChart,
  TopProductsChart,
  OrdersHeatmap,
  InventoryStatusChart,
  ProfitMarginChart,
  OrderStatusChart,
  MonthlyTargetChart,
  PaymentMethodChart,
} from "@/components/analytics";
import { SalesFocusPanel } from "@/components/dashboard/SalesFocusPanel";
import { AnalyticsService } from "@/services/analytics-service";
import { ProductService } from "@/services/product-service";
import { useAuthStore } from "@/store/auth-store";
import { computeDashboardInsights, formatCompactToman } from "@/lib/dashboard-insights";
import { formatPersianNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ProductPagedResult } from "@/types/product";

const RANGE_LABELS: Record<TimeRange, string> = {
  daily: "امروز",
  weekly: "هفته جاری",
  monthly: "ماه جاری",
  yearly: "امسال",
};

function KPISkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} className="h-[116px] rounded-xl" />
      ))}
    </div>
  );
}

export default function Dashboard() {
  const [timeRange, setTimeRange] = useState<TimeRange>("weekly");
  const [categoryId, setCategoryId] = useState<string>("all");
  const queryClient = useQueryClient();
  const authUser = useAuthStore((s) => s.user);
  const fullName = authUser ? `${authUser.firstName || ""} ${authUser.lastName || ""}`.trim() : "";
  const greetingName = authUser?.displayName?.trim() || fullName || authUser?.username;

  const { data: categories = [] } = useQuery({
    queryKey: ["analytics", "filter-categories"],
    queryFn: () => AnalyticsService.getFilterCategories(),
    staleTime: 5 * 60_000,
  });

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ["analytics", "overview", timeRange, categoryId],
    queryFn: () => AnalyticsService.getOverview({ range: timeRange, categoryId }),
    staleTime: 60_000,
  });

  // Lightweight paginated slice (20 lowest-stock SKUs) so Dashboard stays fast without overfetching
  const clientPaging = ProductService.pagingSupport === "client";
  const { data: stockWatchData, isLoading: isProductsLoading } = useQuery<ProductPagedResult>({
    queryKey: clientPaging
      ? ["products", "paged", "all"]
      : ["products", "paged", "dashboard-stock-watch"],
    queryFn: () => ProductService.getPaged({ page: 1, pageSize: 20, sortBy: "stock_asc" }),
    staleTime: 60_000,
    retry: false,
  });

  useEffect(() => {
    if (stockWatchData && !stockWatchData.serverPaged) {
      queryClient.setQueryData(["products", "paged", "all"], stockWatchData);
    }
  }, [stockWatchData, queryClient]);

  const kpis = data?.kpis;
  const watchlistProducts = useMemo(
    () => stockWatchData?.items ?? [],
    [stockWatchData]
  );

  const executiveSummary = useMemo(
    () => computeDashboardInsights(data, watchlistProducts),
    [data, watchlistProducts]
  );

  const selectedCategoryName =
    categoryId === "all"
      ? "کل فروشگاه"
      : categories.find((c) => c.id === categoryId)?.name ?? "دسته‌بندی انتخاب‌شده";

  return (
    <div className="space-y-6 scrollbar-hidden" dir="rtl">
      {/* Executive Command Center Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary via-primary/90 to-accent p-5 text-primary-foreground shadow-lg md:p-7">
        <div className="pointer-events-none absolute -top-24 -left-20 h-64 w-64 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-12 h-72 w-72 rounded-full bg-white/10 blur-3xl" />

        <div className="relative flex flex-col gap-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-white/15 text-primary-foreground border-white/20 hover:bg-white/20 gap-1.5 backdrop-blur-sm">
                  {/* <Sparkles className="h-3.5 w-3.5" /> */}
                  مرکز فرماندهی فروش
                </Badge>
                <span className="text-xs text-primary-foreground/85">
                  دامنه نمایش: <strong>{selectedCategoryName}</strong> • {RANGE_LABELS[timeRange]}
                </span>
                {data?.updatedAt && (
                  <span className="text-xs text-primary-foreground/75">
                    • بروزرسانی:{" "}
                    {new Date(data.updatedAt).toLocaleTimeString("fa-IR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                )}
              </div>

              <h1 className="text-2xl font-bold tracking-tight md:text-3xl">
                {greetingName ? `سلام ${greetingName}، نمای عملکرد فروشگاه` : "داشبورد هوشمند فروشگاه"}
              </h1>

              <p className="max-w-2xl text-xs leading-relaxed text-primary-foreground/90 sm:text-sm">
                {executiveSummary.topCategory
                  ? `دسته «${executiveSummary.topCategory.name}» با ${formatPersianNumber(executiveSummary.topCategory.sharePercent)}٪ سهم فروش پیشرو است${
                      executiveSummary.peakWindow
                        ? ` و اوج تقاضا در ${executiveSummary.peakWindow.day} ساعت ${executiveSummary.peakWindow.hourLabel} ثبت شده است.`
                        : "."
                    }`
                  : "رصد لحظه‌ای درآمد، نرخ تبدیل، سودآوری دسته‌ها و کالاهای نیازمند تامین برای تصمیم‌گیری سریع."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <CategoryFilter
                value={categoryId}
                onChange={setCategoryId}
                categories={categories}
                className="h-9 w-44 bg-white/15 border-white/25 text-primary-foreground placeholder:text-primary-foreground/80"
              />
              <TimeRangeFilter
                value={timeRange}
                onChange={setTimeRange}
                className="bg-white/15 backdrop-blur-sm [&_button]:text-primary-foreground/90 [&_button[data-active='true']]:text-foreground"
              />
              <Button
                variant="secondary"
                size="icon"
                className="h-9 w-9 shrink-0 bg-white/15 text-primary-foreground border border-white/20 hover:bg-white/25"
                onClick={() => refetch()}
                disabled={isFetching}
                aria-label="به‌روزرسانی"
              >
                <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>

          {/* Quick Commerce Action Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                asChild
                size="sm"
                variant="secondary"
                className="h-8 gap-1.5 text-xs font-medium shadow-sm"
              >
                <Link to="/products">
                  <Plus className="h-3.5 w-3.5" />
                  مدیریت و افزودن محصول
                </Link>
              </Button>
              <Button
                asChild
                size="sm"
                variant="ghost"
                className="h-8 gap-1.5 bg-white/10 text-xs text-primary-foreground hover:bg-white/20 hover:text-primary-foreground"
              >
                <Link to="/orders">
                  <ClipboardList className="h-3.5 w-3.5" />
                  سفارشات جاری
                </Link>
              </Button>
              <Button
                asChild
                size="sm"
                variant="ghost"
                className="h-8 gap-1.5 bg-white/10 text-xs text-primary-foreground hover:bg-white/20 hover:text-primary-foreground"
              >
                <Link to="/promotions">
                  <Tag className="h-3.5 w-3.5" />
                  تخفیف و کمپین
                </Link>
              </Button>
              <Button
                asChild
                size="sm"
                variant="ghost"
                className="h-8 gap-1.5 bg-white/10 text-xs text-primary-foreground hover:bg-white/20 hover:text-primary-foreground"
              >
                <Link to="/banners">
                  <ImageIcon className="h-3.5 w-3.5" />
                  بنرهای صفحه اصلی
                </Link>
              </Button>
            </div>

            {(executiveSummary.outOfStockCount > 0 || executiveSummary.lowStockCount > 0) && (
              <Link
                to="/products?focus=low_stock"
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-xs font-medium text-amber-100 border border-amber-300/30 hover:bg-amber-400/30 transition-colors"
              >
                <span>
                  {formatPersianNumber(
                    executiveSummary.outOfStockCount + executiveSummary.lowStockCount
                  )}{" "}
                  کالا نیازمند بررسی موجودی
                </span>
              </Link>
            )}
          </div>
        </div>
      </section>

      {isError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>خطا در دریافت اطلاعات</AlertTitle>
          <AlertDescription>
            ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید.
          </AlertDescription>
        </Alert>
      )}

      {/* Executive KPI Strip */}
      {isLoading ? (
        <KPISkeleton />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <KPICard
            title="درآمد کل"
            value={formatCompactToman(kpis?.revenue ?? 0)}
            change={kpis?.revenueChange}
            trend={(kpis?.revenueChange ?? 0) >= 0 ? "up" : "down"}
            subtitle={
              executiveSummary.grossMarginPercent !== null
                ? `حاشیه ${executiveSummary.grossMarginPercent.toLocaleString("fa-IR")}٪`
                : undefined
            }
            icon={<DollarSign className="h-5 w-5" />}
            variant="primary"
          />
          <KPICard
            title="سفارش‌ها"
            value={formatPersianNumber(kpis?.orders ?? 0)}
            change={kpis?.ordersChange}
            trend={(kpis?.ordersChange ?? 0) >= 0 ? "up" : "down"}
            icon={<ShoppingCart className="h-5 w-5" />}
          />
          <KPICard
            title="میانگین ارزش سبد"
            value={formatCompactToman(kpis?.avgOrder ?? 0)}
            change={kpis?.avgOrderChange}
            trend={(kpis?.avgOrderChange ?? 0) >= 0 ? "up" : "down"}
            icon={<TrendingUp className="h-5 w-5" />}
          />
          <KPICard
            title="نرخ تبدیل"
            value={`${(kpis?.conversionRate ?? 0).toLocaleString("fa-IR")}٪`}
            change={kpis?.conversionRateChange}
            trend={(kpis?.conversionRateChange ?? 0) >= 0 ? "up" : "down"}
            icon={<Percent className="h-5 w-5" />}
            variant="warning"
          />
          <KPICard
            title="مشتریان"
            value={formatPersianNumber(kpis?.customers ?? 0)}
            change={kpis?.customersChange}
            trend={(kpis?.customersChange ?? 0) >= 0 ? "up" : "down"}
            icon={<Users className="h-5 w-5" />}
            variant="success"
          />
          <KPICard
            title="نرخ مرجوعی"
            value={`${(kpis?.returnRate ?? 0).toLocaleString("fa-IR")}٪`}
            change={kpis?.returnRateChange}
            trend={
              (kpis?.returnRateChange ?? 0) === 0
                ? "neutral"
                : (kpis?.returnRateChange ?? 0) < 0
                ? "down"
                : "up"
            }
            inverseTrend
            variant={(kpis?.returnRate ?? 0) >= 5 ? "danger" : "default"}
            icon={<RotateCcw className="h-5 w-5" />}
          />
        </div>
      )}

      {/* Actionable Sales Focus & Growth Intelligence */}
      <SalesFocusPanel
        summary={executiveSummary}
        watchlistProducts={watchlistProducts}
        isLoading={isLoading}
        isProductsLoading={isProductsLoading}
      />

      {/* Analytics Visual Breakdown */}
      {isLoading ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-[340px] rounded-xl lg:col-span-2" />
          <Skeleton className="h-[340px] rounded-xl" />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-foreground">
                عملکرد فروش و سهم دسته‌بندی‌ها
              </h2>
              <span className="text-xs text-muted-foreground">{selectedCategoryName}</span>
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              <SalesOverviewChart
                data={data?.sales ?? []}
                timeRange={timeRange}
                className="lg:col-span-2"
              />
              <CategoryDistributionChart data={data?.categoryDistribution ?? []} />
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-base font-semibold text-foreground">
              سودآوری و جریان سفارشات
            </h2>
            <div className="grid gap-4 lg:grid-cols-3">
              <ProfitMarginChart data={data?.profitMargin ?? []} className="lg:col-span-2" />
              <OrderStatusChart data={data?.orderStatus ?? []} />
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-base font-semibold text-foreground">
              محصولات پیشرو و سلامت موجودی
            </h2>
            <div className="grid gap-4 lg:grid-cols-3">
              <TopProductsChart data={data?.topProducts ?? []} className="lg:col-span-2" />
              <InventoryStatusChart data={data?.inventoryStatus ?? []} />
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-base font-semibold text-foreground">
              اهداف فروش، درگاه‌های پرداخت و زمان‌های اوج تقاضا
            </h2>
            <div className="grid gap-4 lg:grid-cols-2">
              <MonthlyTargetChart data={data?.monthlyTargets ?? []} />
              <PaymentMethodChart data={data?.paymentMethods ?? []} />
            </div>
            <OrdersHeatmap data={data?.ordersHeatmap ?? []} />
          </div>
        </div>
      )}
    </div>
  );
}
