import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Activity,
  BarChart3,
  Coins,
  Cpu,
  FilterX,
  Gauge,
  Image as ImageIcon,
  Layers,
  Monitor,
  RefreshCw,
  Smartphone,
  Sparkles,
  Users,
} from "lucide-react";
import {
  useActivityAnalyticsDashboard,
  useActivityIngestionStats,
  useBehaviorFunnel,
  usePricingPromoEffectiveness,
  useRunActivityRollup,
  useWebVitalsMonitor,
} from "@/hooks/use-behavior-analytics";
import {
  aggregateBannerCampaignRoas,
  aggregateCatalogGaps,
  aggregateMerchandisingFromDailyRows,
} from "@/lib/behavior-adapters";
import { formatPersianNumber } from "@/lib/format";
import { notifyApiError } from "@/lib/notify-error";
import { BehaviorGoalsSection } from "@/components/behavior/BehaviorGoalsSection";
import { FunnelWaterfallPanel } from "@/components/behavior/FunnelWaterfallPanel";
import { MerchandisingMatrixPanel } from "@/components/behavior/MerchandisingMatrixPanel";
import { CatalogGapPanel } from "@/components/behavior/CatalogGapPanel";
import { BannerRoasPanel } from "@/components/behavior/BannerRoasPanel";
import { PricingPromoPanel } from "@/components/behavior/PricingPromoPanel";
import { WebVitalsMonitorPanel } from "@/components/behavior/WebVitalsMonitorPanel";
import { BehaviorDeviceFilter, BehaviorRange } from "@/types/behavior";
import { cn } from "@/lib/utils";

type ExtractionTab =
  | "funnel"
  | "merchandising"
  | "catalog_gaps"
  | "banner_roas"
  | "pricing_promo"
  | "web_vitals";

const RANGE_OPTIONS: { value: BehaviorRange; label: string }[] = [
  { value: "7d", label: "۷ روز اخیر" },
  { value: "30d", label: "۳۰ روز اخیر" },
  { value: "90d", label: "۹۰ روز اخیر" },
];

const DEVICE_OPTIONS: { value: BehaviorDeviceFilter; label: string; icon?: React.ReactNode }[] = [
  { value: "all", label: "همه دستگاه‌ها" },
  { value: "mobile", label: "موبایل", icon: <Smartphone className="h-3.5 w-3.5" /> },
  { value: "desktop", label: "دسکتاپ", icon: <Monitor className="h-3.5 w-3.5" /> },
];

export default function BehaviorAnalytics() {
  const [range, setRange] = useState<BehaviorRange>("7d");
  const [deviceType, setDeviceType] = useState<BehaviorDeviceFilter>("all");
  const [activeTab, setActiveTab] = useState<ExtractionTab>("funnel");

  // Single unified cached CQRS read (< 20ms on RetailEcommerce) shared across panels & KPI goals
  const {
    data: dashboardRes,
    isLoading: dashboardLoading,
  } = useActivityAnalyticsDashboard(range);
  const dashboard = dashboardRes?.data;

  // Funnel panel (reuses dashboard + lazy-loads bounded checkout_step & checkout_friction supplements)
  const { data: funnelRes, isLoading: funnelLoading } = useBehaviorFunnel(
    range,
    deviceType,
    !dashboardLoading,
    dashboard,
  );

  // Web Vitals (reuses dashboard, only queries raw web_vitals fallback if DailyWebVitals is empty)
  const { data: vitalsSummary } = useWebVitalsMonitor(
    range,
    deviceType,
    !dashboardLoading && (activeTab === "web_vitals" || activeTab === "funnel"),
    dashboard,
  );

  // Pricing & Promo only fetched when that tab is open (strict query discipline)
  const { data: promoSummary } = usePricingPromoEffectiveness({
    range,
    page: 1,
    pageSize: 20,
    enabled: activeTab === "pricing_promo",
  });

  // Live backend ingestion queue health & on-demand daily rollup trigger (Admin/Manager/Analytics/Developer)
  const { data: ingestionStats } = useActivityIngestionStats();
  const runRollup = useRunActivityRollup();

  // Derive instant Goal actuals directly from the single cached CQRS dashboard (0 extra API calls!)
  const goalSnapshot = useMemo(() => {
    const gapAgg = dashboard
      ? aggregateCatalogGaps(dashboard.topSearches ?? [], dashboard.zeroResultSearches ?? [])
      : null;
    const bannerAgg = dashboard
      ? aggregateBannerCampaignRoas(dashboard.banners ?? [], dashboard.campaigns ?? [], deviceType)
      : null;
    const merchAgg = dashboard
      ? aggregateMerchandisingFromDailyRows(dashboard.topProducts ?? [])
      : null;

    const totalBannerImpressions = (bannerAgg?.banners ?? []).reduce((s, b) => s + b.impressions, 0);
    const totalBannerClicks = (bannerAgg?.banners ?? []).reduce((s, b) => s + b.clicks, 0);
    const weightedBannerCtr =
      totalBannerImpressions > 0 ? (totalBannerClicks / totalBannerImpressions) * 100 : undefined;

    const totalViews = (merchAgg?.items ?? []).reduce((s, p) => s + p.views, 0);
    const totalCarts = (merchAgg?.items ?? []).reduce((s, p) => s + p.addToCarts, 0);
    const pdpToCartPct = totalViews > 0 ? (totalCarts / totalViews) * 100 : undefined;

    return {
      funnel_conversion_pct: funnelRes?.data?.overallConversionPct,
      auth_gate_pass_pct: funnelRes?.data?.authGatePassPct,
      pdp_to_cart_pct: pdpToCartPct,
      zero_result_search_pct:
        gapAgg && gapAgg.totalSearches > 0 ? gapAgg.zeroResultSearchRatePct : undefined,
      mobile_p75_lcp_ms:
        vitalsSummary?.data?.mobileP75LcpMs && vitalsSummary.data.mobileP75LcpMs > 0
          ? vitalsSummary.data.mobileP75LcpMs
          : undefined,
      promo_success_pct:
        promoSummary?.data && promoSummary.data.promosTotalCount > 0
          ? promoSummary.data.overallPromoSuccessPct
          : undefined,
      banner_ctr_pct: weightedBannerCtr,
    };
  }, [dashboard, deviceType, funnelRes?.data, vitalsSummary?.data, promoSummary?.data]);

  const handleRunRollup = async () => {
    try {
      const res = await runRollup.mutateAsync(undefined);
      toast.success(
        `تجمیع روزانه بروزرسانی شد (${formatPersianNumber(
          res.funnelMetricsUpserted + res.productMetricsUpserted + res.searchMetricsUpserted
        )} ردیف خلاصه)`,
        { id: "activity-rollup-success" },
      );
    } catch (err) {
      notifyApiError(err, "امکان اجرای تجمیع روزانه وجود ندارد (نیازمند دسترسی مدیر/تحلیل)");
    }
  };

  const funnel = funnelRes?.data;

  return (
    <div className="space-y-6" dir="rtl">
      {/* Executive Behavior Intelligence Header */}
      <section className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary via-primary/90 to-accent p-5 text-primary-foreground shadow-lg md:p-6">
        <div className="pointer-events-none absolute -top-20 -left-20 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="bg-white/15 text-primary-foreground border-white/20 gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                هوش رفتاری فروشگاه و بهینه‌سازی تبدیل
              </Badge>
              <span className="text-xs text-primary-foreground/85">
                جداول خلاصه CQRS • کش ۵ دقیقه‌ای • صفحه‌بندی ۲۰تایی سرور
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight md:text-3xl">
              تحلیل رفتار کاربران، قیف فروش و KPIهای رشد
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-primary-foreground/90 sm:text-sm">
              متصل به <code className="font-mono text-[11px]" dir="ltr">/api/Activity/analytics/dashboard</code>: رصد گلوگاه‌های تسویه حساب، ماتریس مرچندایزینگ، گپ کاتالوگ و EAV، عملکرد بنرها و کمپین‌های UTM، قیمت‌گذاری و سرعت واقعی موبایل.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-white/15 p-1 backdrop-blur-sm">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRange(opt.value)}
                  className={cn(
                    "rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                    range === opt.value
                      ? "bg-background text-foreground shadow-sm"
                      : "text-primary-foreground/90 hover:bg-white/10",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-white/15 p-1 backdrop-blur-sm">
              {DEVICE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDeviceType(opt.value)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                    deviceType === opt.value
                      ? "bg-background text-foreground shadow-sm"
                      : "text-primary-foreground/90 hover:bg-white/10",
                  )}
                >
                  {opt.icon}
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="relative mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm" variant="secondary" className="h-8 gap-1.5 text-xs">
              <Link to="/users?tab=activity">
                <Users className="h-3.5 w-3.5" />
                مشاهده رفتار تک‌تک کاربران
              </Link>
            </Button>
            <Button
              asChild
              size="sm"
              variant="ghost"
              className="h-8 gap-1.5 bg-white/10 text-xs text-primary-foreground hover:bg-white/20 hover:text-primary-foreground"
            >
              <Link to="/analytics">
                <BarChart3 className="h-3.5 w-3.5" />
                گزارش مالی و فروش کلی
              </Link>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={runRollup.isPending}
              onClick={handleRunRollup}
              className="h-8 gap-1.5 bg-white/10 text-xs text-primary-foreground hover:bg-white/20 hover:text-primary-foreground"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", runRollup.isPending && "animate-spin")} />
              بروزرسانی تجمیع امروز
            </Button>
          </div>

          {ingestionStats && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-primary-foreground/90 tabular-nums">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1">
                <Cpu className="h-3 w-3" />
                صف دریافت: {formatPersianNumber(ingestionStats.approximateQueueDepth)} /{" "}
                {formatPersianNumber(ingestionStats.capacity)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1">
                ذخیره‌شده: {formatPersianNumber(ingestionStats.flushedTotal)}
              </span>
              {ingestionStats.droppedTotal > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-destructive/80 px-2.5 py-1 text-white">
                  حذف‌شده: {formatPersianNumber(ingestionStats.droppedTotal)}
                </span>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Behavioral KPI Goals */}
      <BehaviorGoalsSection range={range} metrics={goalSnapshot} />

      {/* 6 Highest-Impact Extractions */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as ExtractionTab)}
        dir="rtl"
        className="space-y-4"
      >
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 bg-muted/60 p-1 sm:grid-cols-3 lg:grid-cols-6">
          <TabsTrigger value="funnel" className="gap-1.5 py-2 text-xs">
            <Activity className="h-3.5 w-3.5" />
            ۱. قیف و اصطکاک
          </TabsTrigger>
          <TabsTrigger value="merchandising" className="gap-1.5 py-2 text-xs">
            <Layers className="h-3.5 w-3.5" />
            ۲. مرچندایزینگ محصول
          </TabsTrigger>
          <TabsTrigger value="catalog_gaps" className="gap-1.5 py-2 text-xs">
            <FilterX className="h-3.5 w-3.5" />
            ۳. گپ کاتالوگ و جستجو
          </TabsTrigger>
          <TabsTrigger value="banner_roas" className="gap-1.5 py-2 text-xs">
            <ImageIcon className="h-3.5 w-3.5" />
            ۴. ROAS بنر و کمپین
          </TabsTrigger>
          <TabsTrigger value="pricing_promo" className="gap-1.5 py-2 text-xs">
            <Coins className="h-3.5 w-3.5" />
            ۵. قیمت‌گذاری و تخفیف
          </TabsTrigger>
          <TabsTrigger value="web_vitals" className="gap-1.5 py-2 text-xs">
            <Gauge className="h-3.5 w-3.5" />
            ۶. سرعت و Web Vitals
          </TabsTrigger>
        </TabsList>

        <TabsContent value="funnel" className="mt-0">
          {activeTab === "funnel" && (
            <FunnelWaterfallPanel
              data={funnel}
              endpointAvailable={funnelRes?.endpointAvailable ?? true}
              isLoading={dashboardLoading || funnelLoading}
            />
          )}
        </TabsContent>

        <TabsContent value="merchandising" className="mt-0">
          {activeTab === "merchandising" && <MerchandisingMatrixPanel range={range} />}
        </TabsContent>

        <TabsContent value="catalog_gaps" className="mt-0">
          {activeTab === "catalog_gaps" && (
            <CatalogGapPanel range={range} cachedDashboard={dashboard} />
          )}
        </TabsContent>

        <TabsContent value="banner_roas" className="mt-0">
          {activeTab === "banner_roas" && (
            <BannerRoasPanel
              range={range}
              deviceType={deviceType}
              cachedDashboard={dashboard}
            />
          )}
        </TabsContent>

        <TabsContent value="pricing_promo" className="mt-0">
          {activeTab === "pricing_promo" && <PricingPromoPanel range={range} />}
        </TabsContent>

        <TabsContent value="web_vitals" className="mt-0">
          {activeTab === "web_vitals" && (
            <WebVitalsMonitorPanel
              range={range}
              deviceType={deviceType}
              cachedDashboard={dashboard}
            />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
