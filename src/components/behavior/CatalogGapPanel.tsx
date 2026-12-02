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
import { FilterX, SearchX } from "lucide-react";
import { useCatalogGaps } from "@/hooks/use-behavior-analytics";
import { formatPersianNumber } from "@/lib/format";
import { ApiActivityAnalyticsDashboardDto, BehaviorRange } from "@/types/behavior";
import { BehaviorEmptyState } from "./BehaviorEmptyState";

interface CatalogGapPanelProps {
  range: BehaviorRange;
  cachedDashboard?: ApiActivityAnalyticsDashboardDto;
}

export function CatalogGapPanel({ range, cachedDashboard }: CatalogGapPanelProps) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const { data: result, isLoading, isFetching } = useCatalogGaps({
    range,
    page,
    pageSize,
    cachedDashboard,
  });

  const payload = result?.data;
  const searches = payload?.searches ?? [];
  const filters = payload?.filters ?? [];
  const endpointAvailable = result?.endpointAvailable ?? true;
  const maxTotal = Math.max(
    payload?.searchesTotalCount ?? 0,
    payload?.filtersTotalCount ?? 0
  );

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-[92px] rounded-xl" />
        <Skeleton className="h-[280px] rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4 shadow-none">
          <p className="text-xs text-muted-foreground">کل جستجوهای ثبت‌شده</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">
            {formatPersianNumber(payload?.totalSearches ?? 0)}
          </p>
        </Card>
        <Card className="p-4 shadow-none">
          <p className="text-xs text-muted-foreground">جستجوهای بدون نتیجه (isZeroResult)</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-destructive">
            {formatPersianNumber(payload?.zeroResultSearchCount ?? 0)}
          </p>
        </Card>
        <Card className="p-4 shadow-none">
          <p className="text-xs text-muted-foreground">نرخ بن‌بست جستجو</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-warning">
            {(payload?.zeroResultSearchRatePct ?? 0).toLocaleString("fa-IR", {
              maximumFractionDigits: 1,
            })}
            ٪
          </p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Zero-result searches */}
        <Card className="border-border/70 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <SearchX className="h-4 w-4 text-destructive" />
              <div>
                <CardTitle className="text-base">کلیدواژه‌های جستجوی بدون نتیجه</CardTitle>
                <CardDescription className="text-xs">
                  کالاهایی که کاربران جستجو کرده‌اند ولی موجود نیست (<code className="font-mono">search_performed</code>)
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {searches.length === 0 ? (
              <BehaviorEmptyState
                endpoint="/api/Activity/analytics/search"
                endpointAvailable={endpointAvailable}
                emptyText="جستجوی بدون نتیجه‌ای در این بازه ثبت نشده است."
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="text-right">عبارت جستجو</TableHead>
                    <TableHead className="text-right">تکرار</TableHead>
                    <TableHead className="text-right">نشست یکتا</TableHead>
                    <TableHead className="text-right">پیشنهاد</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {searches.map((s) => (
                    <TableRow key={s.query}>
                      <TableCell className="font-medium">{s.query}</TableCell>
                      <TableCell className="tabular-nums font-semibold">
                        {formatPersianNumber(s.searchCount)}
                      </TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">
                        {formatPersianNumber(s.uniqueSessions)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[11px]">
                          {s.suggestedAction || "بررسی تامین یا مترادف"}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Zero-result EAV filters */}
        <Card className="border-border/70 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <FilterX className="h-4 w-4 text-warning" />
              <div>
                <CardTitle className="text-base">ترکیب فیلترهای EAV بدون نتیجه</CardTitle>
                <CardDescription className="text-xs">
                  ترکیب ویژگی‌های دسته‌بندی که خروجی صفر داده‌اند (<code className="font-mono">filter_applied</code>)
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {filters.length === 0 ? (
              <BehaviorEmptyState
                endpoint="/api/Activity?eventType=filter_applied"
                endpointAvailable={endpointAvailable}
                emptyText="فیلتر بدون نتیجه‌ای در این بازه ثبت نشده است."
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="text-right">دسته‌بندی</TableHead>
                    <TableHead className="text-right">ترکیب ویژگی‌های EAV</TableHead>
                    <TableHead className="text-right">دفعات</TableHead>
                    <TableHead className="text-right">نشست</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filters.map((f, i) => (
                    <TableRow key={`${f.categoryName}-${f.filterSignature}-${i}`}>
                      <TableCell className="font-medium">{f.categoryName}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {f.filterSignature}
                      </TableCell>
                      <TableCell className="tabular-nums font-semibold">
                        {formatPersianNumber(f.filterCount)}
                      </TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">
                        {formatPersianNumber(f.uniqueSessions)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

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
