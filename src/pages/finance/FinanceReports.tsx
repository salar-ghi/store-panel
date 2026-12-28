import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useState, useMemo } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, CheckCircle2, Download, FileText, Scale, TrendingUp } from "lucide-react";
import { formatCompact, formatCurrency } from "@/services/finance-service";
import {
  useBalanceSheet,
  useFinanceBranches,
  useFinanceBranchPerformance,
  useFinanceCashFlow,
  useFinanceSummary,
  useFinanceTransactions,
  useIncomeStatement,
  FinanceOverviewFilterParams,
} from "@/hooks/use-finance";
import { exportToCsv, printFinancialReport } from "@/lib/export-utils";
import { JalaliDateRangePicker } from "@/components/ui/jalali-date-range-picker";
import { formatPersianDateShort } from "@/lib/persian-date";
import { useToast } from "@/hooks/use-toast";

const COLORS = ["hsl(var(--primary))", "hsl(var(--success))", "hsl(var(--warning))", "hsl(var(--destructive))", "hsl(var(--accent))", "hsl(var(--info))"];

export default function FinanceReports() {
  const { toast } = useToast();
  const [branchId, setBranchId] = useState<string>("all");
  const [dateRange, setDateRange] = useState<{ fromDate?: Date; toDate?: Date }>({});

  const filterParams: FinanceOverviewFilterParams = useMemo(
    () => ({
      branchId: branchId === "all" ? undefined : branchId,
      from: dateRange.fromDate ? dateRange.fromDate.toISOString() : undefined,
      to: dateRange.toDate ? dateRange.toDate.toISOString() : undefined,
    }),
    [branchId, dateRange],
  );

  const balanceSheetParams = useMemo(
    () => ({
      branchId: branchId === "all" ? undefined : branchId,
      asOf: dateRange.toDate ? dateRange.toDate.toISOString() : undefined,
    }),
    [branchId, dateRange.toDate],
  );

  const { data: branches = [] } = useFinanceBranches();
  const selectedBranchName = useMemo(
    () => (branchId === "all" ? undefined : branches.find((b) => b.id === branchId)?.name),
    [branchId, branches],
  );

  const { data: txData, isLoading } = useFinanceTransactions({
    pageSize: 1000,
    branchId: branchId === "all" ? undefined : branchId,
  });
  const { data: summary } = useFinanceSummary(filterParams);
  const { data: cashFlow = [], isLoading: isCashFlowLoading } = useFinanceCashFlow(filterParams);
  const { data: rawBranchPerf = [], isLoading: isBranchPerfLoading } = useFinanceBranchPerformance(filterParams);
  const { data: incomeStatement, isLoading: isIncomeLoading } = useIncomeStatement(filterParams);
  const { data: balanceSheet, isLoading: isBalanceLoading } = useBalanceSheet(balanceSheetParams);

  const branchPerf = useMemo(() => {
    if (branchId === "all") return rawBranchPerf;
    return rawBranchPerf.filter((p) => p.branchId === branchId);
  }, [rawBranchPerf, branchId]);

  const tx = useMemo(() => {
    const allTx = txData?.items ?? [];
    return allTx.filter((t) => {
      if (branchId !== "all" && t.branchId !== branchId) return false;
      const d = new Date(t.date).getTime();
      if (dateRange.fromDate && d < dateRange.fromDate.getTime()) return false;
      if (dateRange.toDate && d > dateRange.toDate.getTime() + 86400000) return false;
      return true;
    });
  }, [txData?.items, branchId, dateRange]);

  const activeCurrency = incomeStatement?.currency ?? summary?.currency ?? tx[0]?.currency ?? "IRR";
  const bsCurrency = balanceSheet?.currency ?? activeCurrency;

  const byCategory = Object.entries(
    tx.reduce<Record<string, number>>((acc, t) => {
      const k = t.category ?? "متفرقه";
      acc[k] = (acc[k] ?? 0) + t.amount;
      return acc;
    }, {}),
  ).map(([name, value]) => ({ name, value }));

  const byMethod = Object.entries(
    tx.reduce<Record<string, number>>((acc, t) => {
      acc[t.method] = (acc[t.method] ?? 0) + t.amount;
      return acc;
    }, {}),
  ).map(([name, value]) => ({ name, value }));

  const methodLabels: Record<string, string> = {
    cash: "نقدی",
    card: "کارت",
    bank_transfer: "حواله",
    online_gateway: "درگاه آنلاین",
    cheque: "چک",
    wallet: "کیف پول",
  };

  // Real income statement metrics from backend
  const grossSales = incomeStatement?.grossSales ?? 0;
  const salesReturns = incomeStatement?.salesReturns ?? 0;
  const salesDiscounts = incomeStatement?.salesDiscounts ?? 0;
  const netSales = incomeStatement?.netSales ?? 0;
  const cogs = incomeStatement?.cogs ?? 0;
  const grossProfit = incomeStatement?.grossProfit ?? netSales - cogs;
  const grossMarginPercent =
    typeof incomeStatement?.grossMarginPercent === "number" && Number.isFinite(incomeStatement.grossMarginPercent)
      ? incomeStatement.grossMarginPercent
      : netSales > 0
      ? (grossProfit / netSales) * 100
      : 0;
  const otherIncome = incomeStatement?.otherIncome ?? 0;
  const operatingExpenses = incomeStatement?.operatingExpenses ?? 0;
  const operatingExpenseLines = incomeStatement?.operatingExpenseLines ?? [];
  const taxExpense = incomeStatement?.taxExpense ?? 0;
  const netProfit = incomeStatement?.netProfit ?? grossProfit + otherIncome - operatingExpenses - taxExpense;
  const netMarginPercent =
    typeof incomeStatement?.netMarginPercent === "number" && Number.isFinite(incomeStatement.netMarginPercent)
      ? incomeStatement.netMarginPercent
      : netSales > 0
      ? (netProfit / netSales) * 100
      : 0;
  const totalCostsAndExpenses = cogs + operatingExpenses + taxExpense;

  // Balance sheet values & explicit equilibrium check
  const assets = balanceSheet?.assets ?? [];
  const liabilities = balanceSheet?.liabilities ?? [];
  const equity = balanceSheet?.equity ?? [];
  const totalAssets = balanceSheet?.totalAssets ?? 0;
  const totalLiabilities = balanceSheet?.totalLiabilities ?? 0;
  const totalEquity = balanceSheet?.totalEquity ?? 0;
  const totalLiabilitiesAndEquity = balanceSheet?.totalLiabilitiesAndEquity ?? totalLiabilities + totalEquity;
  const bsDifference =
    typeof balanceSheet?.difference === "number"
      ? balanceSheet.difference
      : totalAssets - totalLiabilitiesAndEquity;
  const isBalanceSheetBalanced =
    typeof balanceSheet?.isBalanced === "boolean"
      ? balanceSheet.isBalanced
      : Math.abs(bsDifference) < 0.01;

  const handleExportExcel = () => {
    const hasData =
      tx.length > 0 ||
      cashFlow.length > 0 ||
      branchPerf.length > 0 ||
      grossSales !== 0 ||
      totalAssets !== 0;
    if (!hasData) {
      toast({ title: "داده‌ای برای خروجی گزارش وجود ندارد", variant: "destructive" });
      return;
    }
    const headers = ["سرفصل گزارش", `مبلغ (${activeCurrency})`];
    const rows: (string | number)[][] = [
      ["شعبه", selectedBranchName ?? "همه شعب"],
      ["--- صورت سود و زیان ---", ""],
      ["فروش ناخالص (Gross Sales)", grossSales],
      ["برگشت از فروش (Returns)", salesReturns],
      ["تخفیف‌های فروش", salesDiscounts],
      ["فروش خالص (Net Sales)", netSales],
      ["بهای تمام‌شده کالای فروش‌رفته (COGS)", cogs],
      ["سود ناخالص (Gross Profit)", grossProfit],
      ["حاشیه سود ناخالص (%)", Number(grossMarginPercent.toFixed(2))],
      ["سایر درآمدها", otherIncome],
      ["هزینه‌های عملیاتی", operatingExpenses],
      ...operatingExpenseLines.map((line) => [`هزینه عملیاتی: ${line.name}`, line.amount]),
      ["مالیات", taxExpense],
      ["سود خالص (Net Profit)", netProfit],
      ["--- ترازنامه ---", ""],
      ["وضعیت ترازنامه", isBalanceSheetBalanced ? "تراز است" : "عدم تراز"],
      ...assets.map((line) => [`دارایی: ${line.name}`, line.amount]),
      ["جمع دارایی‌ها", totalAssets],
      ...liabilities.map((line) => [`بدهی: ${line.name}`, line.amount]),
      ["جمع بدهی‌ها", totalLiabilities],
      ...equity.map((line) => [`حقوق صاحبان سهام: ${line.name}`, line.amount]),
      ["جمع حقوق صاحبان سهام", totalEquity],
      ["جمع بدهی‌ها و حقوق صاحبان سهام", totalLiabilitiesAndEquity],
      ["اختلاف ترازنامه", bsDifference],
      ...byCategory.map((c) => [`دسته: ${c.name}`, c.value]),
      ...byMethod.map((m) => [`روش پرداخت: ${methodLabels[m.name] || m.name}`, m.value]),
      ...cashFlow.map((cf) => [`جریان نقدی (${cf.date}) خالص`, cf.income - cf.expense]),
      ...branchPerf.map((bp) => [`سود شعبه: ${bp.branchName}`, bp.profit]),
    ];
    exportToCsv(
      `financial-report-${branchId === "all" ? "all" : branchId}-${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows,
    );
    toast({ title: "فایل گزارش با موفقیت استخراج شد" });
  };

  const handlePrintPdf = () => {
    printFinancialReport(selectedBranchName ? `گزارش جامع مالی — ${selectedBranchName}` : "گزارش جامع مالی");
  };

  return (
    <div className="space-y-5 animate-fade-in" dir="rtl">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">گزارش‌های مالی</h1>
          <p className="text-sm text-muted-foreground">
            صورت سود و زیان، ترازنامه، جریان نقدی و مقایسه شعب
            {selectedBranchName ? ` — ${selectedBranchName}` : " (همه شعب)"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={branchId} onValueChange={setBranchId}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="انتخاب شعبه" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه شعب</SelectItem>
              {branches.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <JalaliDateRangePicker
            fromDate={dateRange.fromDate}
            toDate={dateRange.toDate}
            onChange={setDateRange}
          />
          <Button variant="outline" onClick={handlePrintPdf}>
            <FileText className="h-4 w-4 ml-2" /> چاپ PDF
          </Button>
          <Button onClick={handleExportExcel}>
            <Download className="h-4 w-4 ml-2" /> دریافت Excel
          </Button>
        </div>
      </div>

      {/* Top KPI Summary Cards (backed by real Income Statement) */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="p-5 border-0 bg-gradient-to-br from-success/10 to-transparent">
          <div className="text-sm text-muted-foreground">فروش خالص (Net Sales)</div>
          <div className="text-2xl font-bold mt-1 text-success tabular-nums">
            {isIncomeLoading ? "—" : formatCurrency(netSales, activeCurrency)}
          </div>
        </Card>
        <Card className="p-5 border-0 bg-gradient-to-br from-warning/10 to-transparent">
          <div className="text-sm text-muted-foreground">سود ناخالص و حاشیه</div>
          <div className="text-2xl font-bold mt-1 text-warning tabular-nums flex items-center gap-2">
            <span>{isIncomeLoading ? "—" : formatCurrency(grossProfit, activeCurrency)}</span>
          </div>
          {!isIncomeLoading && (
            <div className="text-xs text-muted-foreground mt-1">
              حاشیه ناخالص: {grossMarginPercent.toFixed(1)}%
            </div>
          )}
        </Card>
        <Card className="p-5 border-0 bg-gradient-to-br from-destructive/10 to-transparent">
          <div className="text-sm text-muted-foreground">بهای تمام‌شده + هزینه‌ها</div>
          <div className="text-2xl font-bold mt-1 text-destructive tabular-nums">
            {isIncomeLoading ? "—" : formatCurrency(totalCostsAndExpenses, activeCurrency)}
          </div>
        </Card>
        <Card className="p-5 border-0 bg-gradient-to-br from-primary/10 to-transparent">
          <div className="text-sm text-muted-foreground">سود / زیان خالص</div>
          <div className={`text-2xl font-bold mt-1 flex items-center gap-2 tabular-nums ${netProfit >= 0 ? "text-primary" : "text-destructive"}`}>
            <TrendingUp className="h-5 w-5" /> {isIncomeLoading ? "—" : formatCurrency(netProfit, activeCurrency)}
          </div>
        </Card>
      </div>

      <Tabs defaultValue="pl" dir="rtl" className="w-full">
        <TabsList className="flex-wrap h-auto justify-start">
          <TabsTrigger value="pl">سود و زیان</TabsTrigger>
          <TabsTrigger value="balance-sheet">ترازنامه</TabsTrigger>
          <TabsTrigger value="cashflow">جریان نقدی</TabsTrigger>
          <TabsTrigger value="branches">عملکرد شعب</TabsTrigger>
          <TabsTrigger value="category">به تفکیک دسته</TabsTrigger>
          <TabsTrigger value="method">به تفکیک روش پرداخت</TabsTrigger>
        </TabsList>

        {/* Real Income Statement Tab */}
        <TabsContent value="pl" className="text-right">
          <Card className="p-5 border-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-lg">
                  صورت سود و زیان (Income Statement)
                  {selectedBranchName ? ` — ${selectedBranchName}` : ""}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  مبتنی بر حسابداری دوبل، بهای تمام‌شده موجودی (COGS) و هزینه‌های عملیاتی ثبت‌شده در سرور
                </p>
              </div>
              {!isIncomeLoading && (
                <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20">
                  حاشیه سود ناخالص: {grossMarginPercent.toFixed(1)}%
                </Badge>
              )}
            </div>

            {isIncomeLoading ? (
              <Skeleton className="h-72 w-full" />
            ) : (
              <div className="space-y-1.5 max-w-3xl">
                <StatementRow label="فروش ناخالص (Gross Sales)" value={grossSales} currency={activeCurrency} tone="success" prefix="+" />
                <StatementRow label="برگشت از فروش (Returns)" value={salesReturns} currency={activeCurrency} tone="destructive" prefix="-" indent />
                {salesDiscounts > 0 && (
                  <StatementRow label="تخفیف‌های فروش (Discounts)" value={salesDiscounts} currency={activeCurrency} tone="destructive" prefix="-" indent />
                )}
                <div className="border-y py-1 my-1 bg-muted/30 rounded-lg">
                  <StatementRow label="فروش خالص (Net Sales)" value={netSales} currency={activeCurrency} tone="primary" bold />
                </div>

                <StatementRow label="بهای تمام‌شده کالای فروش‌رفته (COGS)" value={cogs} currency={activeCurrency} tone="destructive" prefix="-" />

                <div className="border-y py-1.5 my-1 bg-success/5 rounded-lg flex flex-wrap items-center justify-between px-3">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">سود ناخالص (Gross Profit)</span>
                    <Badge variant="outline" className="text-[11px] bg-success/10 text-success border-success/20">
                      حاشیه: {grossMarginPercent.toFixed(1)}%
                    </Badge>
                  </div>
                  <span className={`font-bold text-base tabular-nums ${grossProfit >= 0 ? "text-success" : "text-destructive"}`}>
                    {formatCurrency(grossProfit, activeCurrency)}
                  </span>
                </div>

                {otherIncome > 0 && (
                  <StatementRow label="سایر درآمدها (Other Income)" value={otherIncome} currency={activeCurrency} tone="success" prefix="+" />
                )}

                <StatementRow label="هزینه‌های عملیاتی (Operating Expenses)" value={operatingExpenses} currency={activeCurrency} tone="destructive" prefix="-" />
                {operatingExpenseLines.length > 0 && (
                  <div className="space-y-0.5 pr-4 border-r border-border/60 mr-3">
                    {operatingExpenseLines.map((line, idx) => (
                      <StatementRow
                        key={`${line.code ?? line.name}-${idx}`}
                        label={line.code ? `${line.code} — ${line.name}` : line.name}
                        value={line.amount}
                        currency={activeCurrency}
                        tone="muted"
                        indent
                      />
                    ))}
                  </div>
                )}

                {taxExpense > 0 && (
                  <StatementRow label="مالیات (Tax)" value={taxExpense} currency={activeCurrency} tone="destructive" prefix="-" />
                )}

                <div className="border-t-2 pt-2 mt-3 flex flex-wrap items-center justify-between px-3 rounded-xl bg-primary/5 py-3">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-lg">سود / زیان خالص (Net Profit)</span>
                    <Badge
                      variant="outline"
                      className={
                        netProfit >= 0
                          ? "bg-success/10 text-success border-success/20"
                          : "bg-destructive/10 text-destructive border-destructive/20"
                      }
                    >
                      حاشیه خالص: {netMarginPercent.toFixed(1)}%
                    </Badge>
                  </div>
                  <span className={`font-bold text-xl tabular-nums ${netProfit >= 0 ? "text-success" : "text-destructive"}`}>
                    {formatCurrency(netProfit, activeCurrency)}
                  </span>
                </div>
              </div>
            )}
          </Card>
        </TabsContent>

        {/* Real Balance Sheet Tab */}
        <TabsContent value="balance-sheet" className="text-right">
          <Card className="p-5 border-0 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-lg flex items-center gap-2">
                  <Scale className="h-5 w-5 text-primary" />
                  ترازنامه (Balance Sheet)
                  {selectedBranchName ? ` — ${selectedBranchName}` : ""}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  تاریخ مبنا:{" "}
                  {balanceSheet?.asOf
                    ? formatPersianDateShort(balanceSheet.asOf)
                    : dateRange.toDate
                    ? formatPersianDateShort(dateRange.toDate)
                    : formatPersianDateShort(new Date())}
                </p>
              </div>
              {!isBalanceLoading && (
                <Badge
                  variant="outline"
                  className={
                    isBalanceSheetBalanced
                      ? "gap-1.5 px-3 py-1 bg-success/10 text-success border-success/30 text-sm"
                      : "gap-1.5 px-3 py-1 bg-destructive/10 text-destructive border-destructive/30 text-sm"
                  }
                >
                  {isBalanceSheetBalanced ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      تراز است (Balanced)
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-4 w-4" />
                      عدم تراز — اختلاف: {formatCurrency(Math.abs(bsDifference), bsCurrency)}
                    </>
                  )}
                </Badge>
              )}
            </div>

            {isBalanceLoading ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Skeleton className="h-64 w-full" />
                <Skeleton className="h-64 w-full" />
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Assets */}
                <div className="rounded-xl border p-4 space-y-3 bg-card">
                  <h4 className="font-semibold text-primary border-b pb-2">دارایی‌ها (Assets)</h4>
                  {assets.length === 0 ? (
                    <div className="py-6 text-center text-xs text-muted-foreground">
                      ردیف دارایی ثبت نشده است.
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {assets.map((line, idx) => (
                        <StatementRow
                          key={`${line.code ?? line.name}-${idx}`}
                          label={line.code ? `${line.code} — ${line.name}` : line.name}
                          value={line.amount}
                          currency={bsCurrency}
                          tone="default"
                        />
                      ))}
                    </div>
                  )}
                  <div className="border-t-2 pt-2">
                    <StatementRow label="جمع دارایی‌ها" value={totalAssets} currency={bsCurrency} tone="primary" bold />
                  </div>
                </div>

                {/* Liabilities + Equity */}
                <div className="rounded-xl border p-4 space-y-4 bg-card">
                  <div className="space-y-2">
                    <h4 className="font-semibold text-destructive border-b pb-2">بدهی‌ها (Liabilities)</h4>
                    {liabilities.length === 0 ? (
                      <div className="py-4 text-center text-xs text-muted-foreground">
                        ردیف بدهی ثبت نشده است.
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {liabilities.map((line, idx) => (
                          <StatementRow
                            key={`${line.code ?? line.name}-${idx}`}
                            label={line.code ? `${line.code} — ${line.name}` : line.name}
                            value={line.amount}
                            currency={bsCurrency}
                            tone="default"
                          />
                        ))}
                      </div>
                    )}
                    <div className="border-t pt-1">
                      <StatementRow label="جمع بدهی‌ها" value={totalLiabilities} currency={bsCurrency} tone="destructive" bold />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h4 className="font-semibold text-success border-b pb-2">حقوق صاحبان سهام (Equity)</h4>
                    {equity.length === 0 ? (
                      <div className="py-4 text-center text-xs text-muted-foreground">
                        ردیف حقوق صاحبان سهام ثبت نشده است.
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {equity.map((line, idx) => (
                          <StatementRow
                            key={`${line.code ?? line.name}-${idx}`}
                            label={line.code ? `${line.code} — ${line.name}` : line.name}
                            value={line.amount}
                            currency={bsCurrency}
                            tone="default"
                          />
                        ))}
                      </div>
                    )}
                    <div className="border-t pt-1">
                      <StatementRow label="جمع حقوق صاحبان سهام" value={totalEquity} currency={bsCurrency} tone="success" bold />
                    </div>
                  </div>

                  <div className="border-t-2 pt-2 bg-muted/30 rounded-lg">
                    <StatementRow
                      label="جمع بدهی‌ها و حقوق صاحبان سهام"
                      value={totalLiabilitiesAndEquity}
                      currency={bsCurrency}
                      tone="primary"
                      bold
                    />
                  </div>
                </div>
              </div>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="cashflow" className="text-right">
          <Card className="p-5 border-0 space-y-5">
            <h3 className="font-semibold">
              جریان نقدی{selectedBranchName ? ` — ${selectedBranchName}` : " (همه شعب)"}
            </h3>
            {isCashFlowLoading ? (
              <Skeleton className="h-72 w-full" />
            ) : cashFlow.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                داده جریان نقدی برای این فیلتر موجود نیست.
              </div>
            ) : (
              <>
                <div className="h-72">
                  <ResponsiveContainer>
                    <AreaChart data={cashFlow}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                      <XAxis dataKey="date" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11 }} />
                      <YAxis stroke="hsl(var(--muted-foreground))" tickFormatter={formatCompact} tick={{ fontSize: 11 }} />
                      <Tooltip contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 12 }} formatter={(v: number) => formatCompact(v)} />
                      <Legend />
                      <Area type="monotone" dataKey="income" stroke="hsl(var(--success))" fill="hsl(var(--success))" fillOpacity={0.18} strokeWidth={2} name="ورودی (درآمد)" />
                      <Area type="monotone" dataKey="expense" stroke="hsl(var(--destructive))" fill="hsl(var(--destructive))" fillOpacity={0.15} strokeWidth={2} name="خروجی (هزینه)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <div className="overflow-x-auto rounded-lg border">
                  <Table dir="rtl">
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="text-right">تاریخ</TableHead>
                        <TableHead className="text-right">ورودی نقدی</TableHead>
                        <TableHead className="text-right">خروجی نقدی</TableHead>
                        <TableHead className="text-right">خالص جریان</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {cashFlow.map((pt) => {
                        const net = pt.income - pt.expense;
                        return (
                          <TableRow key={pt.date}>
                            <TableCell className="text-right text-sm">{pt.date}</TableCell>
                            <TableCell className="text-right text-success tabular-nums">{formatCurrency(pt.income, activeCurrency)}</TableCell>
                            <TableCell className="text-right text-destructive tabular-nums">{formatCurrency(pt.expense, activeCurrency)}</TableCell>
                            <TableCell className={`text-right font-semibold tabular-nums ${net >= 0 ? "text-success" : "text-destructive"}`}>
                              {formatCurrency(net, activeCurrency)}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="branches" className="text-right">
          <Card className="p-5 border-0 space-y-5">
            <h3 className="font-semibold">
              سود و زیان به تفکیک شعبه{selectedBranchName ? ` — ${selectedBranchName}` : ""}
            </h3>
            {isBranchPerfLoading ? (
              <Skeleton className="h-72 w-full" />
            ) : branchPerf.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                داده عملکرد شعب برای این فیلتر موجود نیست.
              </div>
            ) : (
              <>
                <div className="h-72">
                  <ResponsiveContainer>
                    <BarChart data={branchPerf}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                      <XAxis dataKey="branchName" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11 }} />
                      <YAxis stroke="hsl(var(--muted-foreground))" tickFormatter={formatCompact} tick={{ fontSize: 11 }} />
                      <Tooltip contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 12 }} formatter={(v: number) => formatCompact(v)} />
                      <Legend />
                      <Bar dataKey="income" fill="hsl(var(--success))" radius={[8, 8, 0, 0]} name="درآمد" />
                      <Bar dataKey="expense" fill="hsl(var(--destructive))" radius={[8, 8, 0, 0]} name="هزینه" />
                      <Bar dataKey="profit" fill="hsl(var(--primary))" radius={[8, 8, 0, 0]} name="سود خالص" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="overflow-x-auto rounded-lg border">
                  <Table dir="rtl">
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="text-right">شعبه</TableHead>
                        <TableHead className="text-right">تعداد سفارش</TableHead>
                        <TableHead className="text-right">درآمد</TableHead>
                        <TableHead className="text-right">هزینه</TableHead>
                        <TableHead className="text-right">سود خالص</TableHead>
                        <TableHead className="text-right">حاشیه سود</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {branchPerf.map((bp) => {
                        const margin = bp.income > 0 ? (bp.profit / bp.income) * 100 : 0;
                        return (
                          <TableRow key={bp.branchId}>
                            <TableCell className="text-right font-medium">{bp.branchName}</TableCell>
                            <TableCell className="text-right tabular-nums">{new Intl.NumberFormat("fa-IR").format(bp.orders)}</TableCell>
                            <TableCell className="text-right text-success tabular-nums">{formatCurrency(bp.income, activeCurrency)}</TableCell>
                            <TableCell className="text-right text-destructive tabular-nums">{formatCurrency(bp.expense, activeCurrency)}</TableCell>
                            <TableCell className={`text-right font-semibold tabular-nums ${bp.profit >= 0 ? "text-primary" : "text-destructive"}`}>
                              {formatCurrency(bp.profit, activeCurrency)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">{margin.toFixed(1)}%</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="category" className="text-right">
          <Card className="p-5 border-0">
            <h3 className="font-semibold mb-4">حجم تراکنش به تفکیک دسته</h3>
            {isLoading ? (
              <Skeleton className="h-80 w-full" />
            ) : (
              <div className="h-80">
                <ResponsiveContainer>
                  <BarChart data={byCategory}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11 }} />
                    <YAxis stroke="hsl(var(--muted-foreground))" tickFormatter={formatCompact} tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 12 }} formatter={(v: number) => formatCompact(v)} />
                    <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                      {byCategory.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="method" className="text-right">
          <Card className="p-5 border-0">
            <h3 className="font-semibold mb-4">سهم روش‌های پرداخت</h3>
            {isLoading ? (
              <Skeleton className="h-80 w-full" />
            ) : (
              <div className="h-80">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={byMethod} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={60} outerRadius={120} label={(e) => methodLabels[e.name] || e.name}>
                      {byMethod.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 12 }} formatter={(v: number) => formatCompact(v)} />
                    <Legend formatter={(v: string) => methodLabels[v] || v} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function StatementRow({
  label,
  value,
  currency,
  tone = "default",
  prefix,
  bold,
  indent,
}: {
  label: string;
  value: number;
  currency: string;
  tone?: "default" | "primary" | "success" | "destructive" | "muted";
  prefix?: "+" | "-";
  bold?: boolean;
  indent?: boolean;
}) {
  const color =
    tone === "success"
      ? "text-success"
      : tone === "destructive"
      ? "text-destructive"
      : tone === "primary"
      ? "text-primary"
      : tone === "muted"
      ? "text-muted-foreground"
      : "text-foreground";
  return (
    <div
      dir="rtl"
      className={`flex justify-between items-center py-2 px-3 rounded-lg hover:bg-muted/30 text-right ${
        bold ? "text-base" : "text-sm"
      } ${indent ? "pr-6" : ""}`}
    >
      <span className={bold ? "font-bold" : tone === "muted" ? "text-muted-foreground text-xs" : ""}>{label}</span>
      <span className={`${bold ? "font-bold" : "font-semibold"} ${color} tabular-nums text-left`}>
        {prefix ? `${prefix} ` : ""}
        {formatCurrency(Math.abs(value), currency)}
      </span>
    </div>
  );
}
