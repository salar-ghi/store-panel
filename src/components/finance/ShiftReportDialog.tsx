import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Download, Printer, CheckCircle2, AlertTriangle, ArrowDownCircle, ArrowUpCircle } from "lucide-react";
import { formatCurrency } from "@/services/finance-service";
import { ShiftReport, CashierShiftStatus } from "@/types/finance";
import { formatPersianDateShort } from "@/lib/persian-date";
import { exportToCsv, printFinancialReport } from "@/lib/export-utils";

interface ShiftReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  report: ShiftReport | null;
  loading?: boolean;
}

const statusLabels: Record<CashierShiftStatus, string> = {
  Open: "باز",
  Closed: "بسته شده",
  Reconciled: "تسویه و مغایرت‌گیری شده",
};

function formatDateTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const time = d.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
  return `${formatPersianDateShort(d)} - ${time}`;
}

export function ShiftReportDialog({ open, onOpenChange, report, loading }: ShiftReportDialogProps) {
  const currency = report?.currency ?? "IRR";
  const variance = report?.variance;
  const hasVariance = typeof variance === "number";

  const handleExport = () => {
    if (!report) return;
    const label = report.isZReport ? "z-report" : "x-report";
    const headers = ["سرفصل", "مقدار"];
    const rows: (string | number | undefined)[][] = [
      ["نوع گزارش", report.isZReport ? "گزارش Z (پایان شیفت)" : "گزارش X (میانی)"],
      ["شناسه شیفت", report.shiftId],
      ["صندوق", report.registerName || report.registerId],
      ["شعبه", report.branchName || report.branchId],
      ["صندوق‌دار", report.cashierUserId],
      ["وضعیت", statusLabels[report.status] ?? report.status],
      ["زمان باز شدن", formatDateTime(report.openedAt)],
      ["زمان بسته شدن", formatDateTime(report.closedAt)],
      ["تعداد سفارش‌ها", report.orderCount],
      ["موجودی اولیه", report.openingFloat],
      ["فروش نقدی", report.cashSales],
      ["فروش کارت‌خوان", report.cardPosSales],
      ["فروش کیف پول", report.walletSales],
      ["فروش انتقال بانکی", report.bankTransferSales],
      ["فروش اعتباری", report.creditSales],
      ["فروش ناخالص", report.grossSales],
      ["مرجوعی نقدی", report.cashRefunds],
      ["کل مرجوعی‌ها", report.totalRefunds],
      ["فروش خالص", report.netSales],
      ["مجموع واریز نقدی (CashIn)", report.cashInTotal],
      ["مجموع برداشت نقدی (CashDrop)", report.cashDropTotal],
      ["موجودی نقدی مورد انتظار", report.expectedCash],
      ["موجودی نقدی شمارش‌شده", report.countedCash ?? "—"],
      ["مغایرت صندوق", report.variance ?? "—"],
      ["شناسه سند مغایرت", report.varianceJournalEntryId ?? "—"],
      ["یادداشت بستن شیفت", report.closingNotes ?? "—"],
      ...report.movements.map((m, idx) => [
        `حرکت نقدی ${idx + 1} (${m.type === "CashIn" ? "واریز" : "برداشت"})`,
        `${m.amount} | ${m.reason ?? "—"} | ${formatDateTime(m.occurredAt)}`,
      ]),
    ];
    exportToCsv(`${label}-${report.shiftId.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle>
              {report?.isZReport ? "گزارش Z (پایان شیفت)" : "گزارش X (میانی شیفت)"}
            </DialogTitle>
            {report && (
              <Badge
                variant="outline"
                className={
                  report.isZReport
                    ? "bg-primary/10 text-primary border-primary/20"
                    : "bg-info/10 text-info border-info/20"
                }
              >
                {statusLabels[report.status] ?? report.status}
              </Badge>
            )}
          </div>
        </DialogHeader>

        {loading ? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        ) : !report ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            اطلاعات گزارش در دسترس نیست.
          </div>
        ) : (
          <div className="space-y-4">
            {/* Shift metadata */}
            <Card className="p-4 bg-muted/30 border-0 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="text-muted-foreground">صندوق</div>
                <div className="font-semibold mt-0.5">{report.registerName || report.registerId}</div>
              </div>
              <div>
                <div className="text-muted-foreground">شعبه</div>
                <div className="font-semibold mt-0.5">{report.branchName || report.branchId}</div>
              </div>
              <div>
                <div className="text-muted-foreground">صندوق‌دار</div>
                <div className="font-semibold mt-0.5 truncate">{report.cashierUserId}</div>
              </div>
              <div>
                <div className="text-muted-foreground">تعداد سفارش</div>
                <div className="font-semibold mt-0.5">
                  {new Intl.NumberFormat("fa-IR").format(report.orderCount)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">باز شدن شیفت</div>
                <div className="font-medium mt-0.5">{formatDateTime(report.openedAt)}</div>
              </div>
              <div>
                <div className="text-muted-foreground">بسته شدن شیفت</div>
                <div className="font-medium mt-0.5">{formatDateTime(report.closedAt)}</div>
              </div>
              <div>
                <div className="text-muted-foreground">زمان تولید گزارش</div>
                <div className="font-medium mt-0.5">{formatDateTime(report.generatedAt)}</div>
              </div>
              <div>
                <div className="text-muted-foreground">واحد پول</div>
                <div className="font-semibold mt-0.5">{currency}</div>
              </div>
            </Card>

            {/* Sales summary */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <MetricBox label="فروش نقدی" value={formatCurrency(report.cashSales, currency)} />
              <MetricBox label="فروش کارت‌خوان (POS)" value={formatCurrency(report.cardPosSales, currency)} />
              <MetricBox label="کیف پول" value={formatCurrency(report.walletSales, currency)} />
              <MetricBox label="انتقال بانکی" value={formatCurrency(report.bankTransferSales, currency)} />
              <MetricBox label="فروش اعتباری / نسیه" value={formatCurrency(report.creditSales, currency)} />
              <MetricBox label="فروش ناخالص" value={formatCurrency(report.grossSales, currency)} highlight="primary" />
              <MetricBox label="مرجوعی نقدی" value={formatCurrency(report.cashRefunds, currency)} highlight="destructive" />
              <MetricBox label="کل مرجوعی‌ها" value={formatCurrency(report.totalRefunds, currency)} highlight="destructive" />
              <MetricBox label="فروش خالص" value={formatCurrency(report.netSales, currency)} highlight="success" />
            </div>

            {/* Cash drawer reconciliation */}
            <Card className="p-4 border-0 bg-card shadow-sm space-y-2">
              <h4 className="font-semibold text-sm mb-2">تطبیق کشوی پول و صندوق</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
                <DrawerRow label="موجودی اولیه (Opening Float)" value={formatCurrency(report.openingFloat, currency)} />
                <DrawerRow label="مجموع واریز نقدی (Cash In)" value={formatCurrency(report.cashInTotal, currency)} tone="success" />
                <DrawerRow label="مجموع برداشت نقدی (Cash Drop)" value={formatCurrency(report.cashDropTotal, currency)} tone="destructive" />
                <DrawerRow label="موجودی مورد انتظار" value={formatCurrency(report.expectedCash, currency)} bold />
                {typeof report.countedCash === "number" && (
                  <DrawerRow label="موجودی شمارش‌شده" value={formatCurrency(report.countedCash, currency)} bold />
                )}
              </div>

              {hasVariance && (
                <div
                  className={`mt-3 flex items-center justify-between p-3 rounded-xl text-sm font-semibold ${
                    variance === 0
                      ? "bg-success/10 text-success"
                      : variance < 0
                      ? "bg-destructive/10 text-destructive"
                      : "bg-warning/10 text-warning"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {variance === 0 ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <AlertTriangle className="h-4 w-4" />
                    )}
                    {variance === 0
                      ? "صندوق تراز است (بدون مغایرت)"
                      : variance < 0
                      ? "کسری صندوق"
                      : "اضافه صندوق"}
                  </span>
                  <span dir="ltr">{formatCurrency(variance, currency)}</span>
                </div>
              )}

              {report.varianceJournalEntryId && (
                <p className="text-xs text-muted-foreground pt-1">
                  شناسه سند حسابداری مغایرت:{" "}
                  <span className="font-mono">{report.varianceJournalEntryId}</span>
                </p>
              )}

              {report.closingNotes && (
                <p className="text-xs text-muted-foreground pt-1">
                  یادداشت بستن شیفت: {report.closingNotes}
                </p>
              )}
            </Card>

            {/* Cash movements */}
            <div className="space-y-2">
              <h4 className="font-semibold text-sm">حرکت‌های نقدی شیفت ({report.movements.length})</h4>
              {report.movements.length === 0 ? (
                <div className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                  حرکت نقدی (واریز/برداشت) در این شیفت ثبت نشده است.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead>نوع</TableHead>
                        <TableHead>مبلغ</TableHead>
                        <TableHead>مانده مورد انتظار</TableHead>
                        <TableHead>دلیل / شرح</TableHead>
                        <TableHead>زمان</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.movements.map((m) => (
                        <TableRow key={m.id}>
                          <TableCell>
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-medium ${
                                m.type === "CashIn" ? "text-success" : "text-destructive"
                              }`}
                            >
                              {m.type === "CashIn" ? (
                                <ArrowDownCircle className="h-3.5 w-3.5" />
                              ) : (
                                <ArrowUpCircle className="h-3.5 w-3.5" />
                              )}
                              {m.type === "CashIn" ? "واریز نقدی" : "برداشت نقدی"}
                            </span>
                          </TableCell>
                          <TableCell className="font-semibold tabular-nums">
                            {formatCurrency(m.amount, m.currency)}
                          </TableCell>
                          <TableCell className="text-xs tabular-nums">
                            {formatCurrency(m.expectedCashAfter, m.currency)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {m.reason || "—"}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatDateTime(m.occurredAt)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            بستن
          </Button>
          {report && (
            <>
              <Button
                variant="outline"
                onClick={() =>
                  printFinancialReport(
                    report.isZReport ? "گزارش Z پایان شیفت" : "گزارش X میانی شیفت",
                  )
                }
              >
                <Printer className="h-4 w-4 ml-2" />
                چاپ
              </Button>
              <Button onClick={handleExport}>
                <Download className="h-4 w-4 ml-2" />
                خروجی CSV
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MetricBox({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: "primary" | "success" | "destructive";
}) {
  const tone =
    highlight === "primary"
      ? "bg-primary/10 text-primary"
      : highlight === "success"
      ? "bg-success/10 text-success"
      : highlight === "destructive"
      ? "bg-destructive/10 text-destructive"
      : "bg-muted/40 text-foreground";
  return (
    <div className={`p-3 rounded-xl ${tone}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-bold text-sm mt-1 tabular-nums">{value}</div>
    </div>
  );
}

function DrawerRow({
  label,
  value,
  tone,
  bold,
}: {
  label: string;
  value: string;
  tone?: "success" | "destructive";
  bold?: boolean;
}) {
  return (
    <div className="flex items-center justify-between py-1 border-b border-border/40">
      <span className={bold ? "font-semibold" : "text-muted-foreground"}>{label}</span>
      <span
        className={`tabular-nums ${bold ? "font-bold" : "font-medium"} ${
          tone === "success" ? "text-success" : tone === "destructive" ? "text-destructive" : ""
        }`}
      >
        {value}
      </span>
    </div>
  );
}
