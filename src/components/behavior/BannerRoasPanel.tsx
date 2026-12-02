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
import { Image as ImageIcon, Megaphone } from "lucide-react";
import { useBannerCampaignRoas } from "@/hooks/use-behavior-analytics";
import { formatPersianNumber, formatPrice } from "@/lib/format";
import { ApiActivityAnalyticsDashboardDto, BehaviorDeviceFilter, BehaviorRange } from "@/types/behavior";
import { BehaviorEmptyState } from "./BehaviorEmptyState";

interface BannerRoasPanelProps {
  range: BehaviorRange;
  deviceType: BehaviorDeviceFilter;
  cachedDashboard?: ApiActivityAnalyticsDashboardDto;
}

export function BannerRoasPanel({ range, deviceType, cachedDashboard }: BannerRoasPanelProps) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const { data: result, isLoading, isFetching } = useBannerCampaignRoas({
    range,
    deviceType,
    page,
    pageSize,
    cachedDashboard,
  });

  const payload = result?.data;
  const banners = payload?.banners ?? [];
  const campaigns = payload?.campaigns ?? [];
  const endpointAvailable = result?.endpointAvailable ?? true;
  const maxTotal = Math.max(
    payload?.bannersTotalCount ?? 0,
    payload?.campaignsTotalCount ?? 0
  );

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-[260px] rounded-xl" />
        <Skeleton className="h-[240px] rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="border-border/70 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-primary" />
            <div>
              <CardTitle className="text-base sm:text-lg">
                عملکرد واقعی بنرها تا خرید (banner_impression ← banner_click ← purchase)
              </CardTitle>
              <CardDescription className="text-xs">
                سنجش CTR و درآمد منتسب به هر جایگاه (<code className="font-mono">slot</code> /{" "}
                <code className="font-mono">position</code>) و دستگاه، نه صرفاً تعداد کلیک
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {banners.length === 0 ? (
            <BehaviorEmptyState
              endpoint="/api/Activity/analytics/banners"
              endpointAvailable={endpointAvailable}
              emptyText="داده‌ای از نمایش و کلیک بنرها در این بازه ثبت نشده است."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="text-right">بنر و جایگاه</TableHead>
                    <TableHead className="text-right">دستگاه</TableHead>
                    <TableHead className="text-right">نمایش</TableHead>
                    <TableHead className="text-right">کلیک (CTR)</TableHead>
                    <TableHead className="text-right">سفارش منتسب</TableHead>
                    <TableHead className="text-right">درآمد منتسب</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {banners.map((b, i) => (
                    <TableRow key={`${b.bannerId}-${b.slot}-${b.deviceType}-${i}`}>
                      <TableCell>
                        <div className="font-medium text-sm">{b.bannerName}</div>
                        <div className="text-[11px] text-muted-foreground">
                          جایگاه: {b.slot}
                          {b.position ? ` • موقعیت ${b.position}` : ""}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[11px]">
                          {b.deviceType === "mobile"
                            ? "موبایل"
                            : b.deviceType === "desktop"
                            ? "دسکتاپ"
                            : "همه"}
                        </Badge>
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {formatPersianNumber(b.impressions)}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        <span className="font-semibold">{formatPersianNumber(b.clicks)}</span>{" "}
                        <span className="text-xs text-muted-foreground">
                          ({b.ctrPct.toLocaleString("fa-IR", { maximumFractionDigits: 2 })}٪)
                        </span>
                      </TableCell>
                      <TableCell className="tabular-nums font-semibold">
                        {b.hasOrderAttribution ? formatPersianNumber(b.attributedOrders) : "—"}
                      </TableCell>
                      <TableCell className="tabular-nums font-semibold text-success">
                        {b.hasOrderAttribution ? formatPrice(b.attributedRevenue) : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-border/70 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-accent" />
            <div>
              <CardTitle className="text-base sm:text-lg">
                بازگشت سرمایه کمپین‌ها (utmSource / utmCampaign ← purchase)
              </CardTitle>
              <CardDescription className="text-xs">
                تشخیص دقیق کانال‌ها و کمپین‌های تبلیغاتی با بیشترین نرخ خرید و میانگین سبد (AOV)
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {campaigns.length === 0 ? (
            <BehaviorEmptyState
              endpoint="/api/Activity/analytics/campaigns"
              endpointAvailable={endpointAvailable}
              emptyText="داده‌ای با تگ‌های UTM در این بازه ثبت نشده است."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="text-right">منبع / کمپین</TableHead>
                    <TableHead className="text-right">نشست</TableHead>
                    <TableHead className="text-right">افزودن به سبد</TableHead>
                    <TableHead className="text-right">خرید (تبدیل)</TableHead>
                    <TableHead className="text-right">میانگین سبد (AOV)</TableHead>
                    <TableHead className="text-right">درآمد کل</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {campaigns.map((c, i) => (
                    <TableRow key={`${c.utmSource}-${c.utmCampaign}-${i}`}>
                      <TableCell>
                        <div className="font-medium text-sm" dir="ltr">
                          {c.utmSource || "direct"} / {c.utmCampaign || "(none)"}
                        </div>
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {formatPersianNumber(c.sessions)}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {formatPersianNumber(c.addToCarts)}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        <span className="font-semibold">{formatPersianNumber(c.purchases)}</span>{" "}
                        <span className="text-xs text-muted-foreground">
                          ({c.conversionPct.toLocaleString("fa-IR", { maximumFractionDigits: 2 })}٪)
                        </span>
                      </TableCell>
                      <TableCell className="tabular-nums">{formatPrice(c.aov)}</TableCell>
                      <TableCell className="tabular-nums font-semibold text-success">
                        {formatPrice(c.revenue)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {maxTotal > 0 && (
        <DataTablePagination
          pageIndex={page}
          pageSize={pageSize}
          totalCount={maxTotal}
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
  );
}
