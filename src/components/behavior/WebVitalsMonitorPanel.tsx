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
import { Gauge, Monitor, Smartphone } from "lucide-react";
import { useWebVitalsMonitor } from "@/hooks/use-behavior-analytics";
import {
  ROUTE_GROUP_LABELS,
  formatMsPersian,
  rateCls,
  rateLcp,
  rateTtfb,
} from "@/lib/behavior-analytics";
import { formatPersianNumber } from "@/lib/format";
import {
  ApiActivityAnalyticsDashboardDto,
  BehaviorDeviceFilter,
  BehaviorRange,
  WebVitalRating,
} from "@/types/behavior";
import { BehaviorEmptyState } from "./BehaviorEmptyState";
import { cn } from "@/lib/utils";

interface WebVitalsMonitorPanelProps {
  range: BehaviorRange;
  deviceType: BehaviorDeviceFilter;
  cachedDashboard?: ApiActivityAnalyticsDashboardDto;
}

const ratingBadge: Record<WebVitalRating, { label: string; cls: string }> = {
  good: { label: "خوب", cls: "bg-success/10 text-success border-success/25" },
  needs_improvement: {
    label: "نیازمند بهبود",
    cls: "bg-warning/15 text-warning border-warning/30",
  },
  poor: { label: "کند / ضعیف", cls: "bg-destructive/10 text-destructive border-destructive/25" },
};

export function WebVitalsMonitorPanel({
  range,
  deviceType,
  cachedDashboard,
}: WebVitalsMonitorPanelProps) {
  const { data: result, isLoading } = useWebVitalsMonitor(range, deviceType, true, cachedDashboard);
  const payload = result?.data;
  const rows = payload?.rows ?? [];
  const endpointAvailable = result?.endpointAvailable ?? true;
  const dataSource = result?.dataSource;

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-[100px] rounded-xl" />
        <Skeleton className="h-[280px] rounded-xl" />
      </div>
    );
  }

  const mobileLcp = payload?.mobileP75LcpMs ?? 0;
  const desktopLcp = payload?.desktopP75LcpMs ?? 0;
  const mobileTtfb = payload?.mobileP75TtfbMs ?? 0;
  const mobileCls = payload?.mobileP75Cls ?? 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4 shadow-none">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>p75 LCP موبایل</span>
            <Smartphone className="h-4 w-4" />
          </div>
          <p className="mt-1 text-xl font-bold tabular-nums">{formatMsPersian(mobileLcp)}</p>
          {mobileLcp > 0 && (
            <Badge variant="outline" className={cn("mt-1.5 text-[10px]", ratingBadge[rateLcp(mobileLcp)].cls)}>
              {ratingBadge[rateLcp(mobileLcp)].label} (هدف ≤ ۲.۵ ثانیه)
            </Badge>
          )}
        </Card>

        <Card className="p-4 shadow-none">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>p75 LCP دسکتاپ</span>
            <Monitor className="h-4 w-4" />
          </div>
          <p className="mt-1 text-xl font-bold tabular-nums">{formatMsPersian(desktopLcp)}</p>
          {desktopLcp > 0 && (
            <Badge variant="outline" className={cn("mt-1.5 text-[10px]", ratingBadge[rateLcp(desktopLcp)].cls)}>
              {ratingBadge[rateLcp(desktopLcp)].label}
            </Badge>
          )}
        </Card>

        <Card className="p-4 shadow-none">
          <p className="text-xs text-muted-foreground">p75 TTFB موبایل</p>
          <p className="mt-1 text-xl font-bold tabular-nums">{formatMsPersian(mobileTtfb)}</p>
          {mobileTtfb > 0 && (
            <Badge variant="outline" className={cn("mt-1.5 text-[10px]", ratingBadge[rateTtfb(mobileTtfb)].cls)}>
              {ratingBadge[rateTtfb(mobileTtfb)].label} (هدف ≤ ۸۰۰ ms)
            </Badge>
          )}
        </Card>

        <Card className="p-4 shadow-none">
          <p className="text-xs text-muted-foreground">p75 CLS موبایل (ثبات چیدمان)</p>
          <p className="mt-1 text-xl font-bold tabular-nums">
            {mobileCls > 0 ? mobileCls.toLocaleString("fa-IR", { maximumFractionDigits: 3 }) : "—"}
          </p>
          {mobileCls > 0 && (
            <Badge variant="outline" className={cn("mt-1.5 text-[10px]", ratingBadge[rateCls(mobileCls)].cls)}>
              {ratingBadge[rateCls(mobileCls)].label} (هدف ≤ ۰.۱)
            </Badge>
          )}
        </Card>
      </div>

      <Card className="border-border/70 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-primary" />
            <div>
              <CardTitle className="text-base sm:text-lg">
                پایش سرعت و نرخ تبدیل صفحات (Core Web Vitals: p75 LCP / TTFB / CLS)
              </CardTitle>
              <CardDescription className="text-xs">
                سنجش عملکرد واقعی روی اینترنت موبایل ایران به تفکیک گروه صفحه (<code className="font-mono">routeGroup</code>) و دستگاه
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <BehaviorEmptyState
              endpoint="/api/Activity/analytics/web-vitals"
              endpointAvailable={endpointAvailable}
              emptyText="داده‌ای از رویداد web_vitals در این بازه دریافت نشده است."
            />
          ) : (
            <div className="space-y-2">
              {dataSource === "raw_sample" && (
                <p className="text-[11px] text-muted-foreground">
                  نمایش از رویدادهای زنده <code className="font-mono" dir="ltr">GET /api/Activity?eventType=web_vitals</code> (تا زمان اصلاح نگاشت <code className="font-mono" dir="ltr">lcpMs/ttfbMs/cls</code> در <code className="font-mono" dir="ltr">ActivityRollupService</code> بک‌اند).
                </p>
              )}
              <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="text-right">گروه صفحه (routeGroup)</TableHead>
                    <TableHead className="text-right">دستگاه</TableHead>
                    <TableHead className="text-right">نمونه</TableHead>
                    <TableHead className="text-right">p75 LCP</TableHead>
                    <TableHead className="text-right">p75 TTFB</TableHead>
                    <TableHead className="text-right">p75 CLS</TableHead>
                    <TableHead className="text-right">نرخ تبدیل</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r, i) => {
                    const lcpBadge = ratingBadge[rateLcp(r.p75LcpMs)];
                    const ttfbBadge = ratingBadge[rateTtfb(r.p75TtfbMs)];
                    const clsBadge = ratingBadge[rateCls(r.p75Cls)];
                    return (
                      <TableRow key={`${r.routeGroup}-${r.deviceType}-${i}`}>
                        <TableCell>
                          <span className="text-xs font-medium">
                            {ROUTE_GROUP_LABELS[r.routeGroup] ?? r.routeGroup}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[11px]">
                            {r.deviceType === "mobile"
                              ? "موبایل"
                              : r.deviceType === "tablet"
                              ? "تبلت"
                              : "دسکتاپ"}
                          </Badge>
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {formatPersianNumber(r.samples)}
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {r.p75LcpMs > 0 ? (
                            <Badge variant="outline" className={cn("text-[11px]", lcpBadge.cls)}>
                              {formatMsPersian(r.p75LcpMs)}
                            </Badge>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {r.p75TtfbMs > 0 ? (
                            <Badge variant="outline" className={cn("text-[11px]", ttfbBadge.cls)}>
                              {formatMsPersian(r.p75TtfbMs)}
                            </Badge>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="tabular-nums">
                          <Badge variant="outline" className={cn("text-[11px]", clsBadge.cls)}>
                            {r.p75Cls.toLocaleString("fa-IR", { maximumFractionDigits: 3 })}
                          </Badge>
                        </TableCell>
                        <TableCell className="tabular-nums font-semibold text-primary">
                          {r.conversionPct.toLocaleString("fa-IR", { maximumFractionDigits: 2 })}٪
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
