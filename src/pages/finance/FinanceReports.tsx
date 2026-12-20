import { Card } from "@/components/ui/card";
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
import { Download, FileText, TrendingUp } from "lucide-react";
import { formatCompact, formatCurrency } from "@/services/finance-service";
import {
  useFinanceBranches,
  useFinanceBranchPerformance,
  useFinanceCashFlow,
  useFinanceSummary,
  useFinanceTransactions,
  FinanceOverviewFilterParams,
} from "@/hooks/use-finance";
import { exportToCsv, printFinancialReport } from "@/lib/export-utils";
import { JalaliDateRangePicker } from "@/components/ui/jalali-date-range-picker";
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

  const activeCurrency = summary?.currency ?? tx[0]?.currency ?? "IRR";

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

  const saleIncome = tx.filter((t) => t.type === "sale").reduce((s, t) => s + t.amount, 0);
  const refundIncome = tx.filter((t) => t.type === "refund").reduce((s, t) => s + t.amount, 0);
  const otherIncome = tx.filter((t) => t.type === "income_other").reduce((s, t) => s + t.amount, 0);
  const totalIncome = saleIncome + refundIncome + otherIncome;

  const purchaseExpense = tx.filter((t) => t.type === "purchase").reduce((s, t) => s + t.amount, 0);
  const operatingExpense = tx.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
  const salaryExpense = tx.filter((t) => t.type === "salary").reduce((s, t) => s + t.amount, 0);
  const billExpense = tx.filter((t) => t.type === "bill").reduce((s, t) => s + t.amount, 0);
  const taxExpense = tx.filter((t) => t.type === "tax").reduce((s, t) => s + t.amount, 0);
  const totalExpense = purchaseExpense + operatingExpense + salaryExpense + billExpense + taxExpense;
  const netProfit = totalIncome - totalExpense;

  const handleExportExcel = () => {
    if (tx.length === 0 && cashFlow.length === 0 && branchPerf.length === 0) {
      toast({ title: "داده‌ای برای خروجی گزارش وجود ندارد", variant: "destructive" });
      return;
    }
    const headers = ["سرفصل گزارش", `مبلغ (${activeCurrency})`];
    const rows: (string | number)[][] = [
      ["شعبه", selectedBranchName ?? "همه شعب"],
      ["فروش", saleIncome],
      ["بازگشت وجه", refundIncome],
      ["سایر درآمدها", otherIncome],
      ["درآمد کل", totalIncome],
      ["بهای تمام شده کالا", purchaseExpense],
      ["هزینه‌های عملیاتی", operatingExpense],
      ["حقوق و دستمزد", salaryExpense],
      ["قبوض", billExpense],
      ["مالیات", taxExpense],
      ["هزینه کل", totalExpense],
      ["سود خالص", netProfit],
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
            سود و زیان، جریان نقدی و مقایسه شعب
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

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5 border-0 bg-gradient-to-br from-success/10 to-transparent">
          <div className="text-sm text-muted-foreground">کل درآمد</div>
          <div className="text-2xl font-bold mt-1 text-success">
            {isLoading ? "—" : formatCurrency(totalIncome, activeCurrency)}
          </div>
        </Card>
        <Card className="p-5 border-0 bg-gradient-to-br from-destructive/10 to-transparent">
          <div className="text-sm text-muted-foreground">کل هزینه</div>
          <div className="text-2xl font-bold mt-1 text-destructive">
            {isLoading ? "—" : formatCurrency(totalExpense, activeCurrency)}
          </div>
        </Card>
        <Card className="p-5 border-0 bg-gradient-to-br from-primary/10 to-transparent">
          <div className="text-sm text-muted-foreground">سود خالص</div>
          <div className="text-2xl font-bold mt-1 text-primary flex items-center gap-2">
            <TrendingUp className="h-5 w-5" /> {isLoading ? "—" : formatCurrency(netProfit, activeCurrency)}
          </div>
        </Card>
      </div>

      {isLoading ? (
        <Card className="p-5 border-0">
          <Skeleton className="h-80 w-full" />
        </Card>
      ) : (
        <Tabs defaultValue="category">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="category">به تفکیک دسته</TabsTrigger>
            <TabsTrigger value="method">به تفکیک روش پرداخت</TabsTrigger>
            <TabsTrigger value="pl">سود و زیان</TabsTrigger>
            <TabsTrigger value="cashflow">جریان نقدی</TabsTrigger>
            <TabsTrigger value="branches">عملکرد شعب</TabsTrigger>
          </TabsList>

          <TabsContent value="category">
            <Card className="p-5 border-0">
              <h3 className="font-semibold mb-4">حجم تراکنش به تفکیک دسته</h3>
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
            </Card>
          </TabsContent>

          <TabsContent value="method">
            <Card className="p-5 border-0">
              <h3 className="font-semibold mb-4">سهم روش‌های پرداخت</h3>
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
            </Card>
          </TabsContent>

          <TabsContent value="pl">
            <Card className="p-5 border-0">
              <h3 className="font-semibold mb-4">
                صورت سود و زیان{selectedBranchName ? ` — ${selectedBranchName}` : ""}
              </h3>
              <div className="space-y-2 max-w-2xl">
                <Row label="درآمد فروش" value={saleIncome} currency={activeCurrency} positive />
                <Row label="بازگشت وجه" value={refundIncome} currency={activeCurrency} positive />
                <Row label="سایر درآمدها" value={otherIncome} currency={activeCurrency} positive />
                <Row label="بهای تمام شده کالا" value={purchaseExpense} currency={activeCurrency} />
                <Row label="هزینه‌های عملیاتی" value={operatingExpense} currency={activeCurrency} />
                <Row label="حقوق و دستمزد" value={salaryExpense} currency={activeCurrency} />
                <Row label="قبوض" value={billExpense} currency={activeCurrency} />
                <Row label="مالیات" value={taxExpense} currency={activeCurrency} />
                <div className="border-t pt-2 mt-2">
                  <Row label="سود خالص" value={netProfit} currency={activeCurrency} positive={netProfit >= 0} bold />
                </div>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="cashflow">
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
                    <Table>
                      <TableHeader className="bg-muted/40">
                        <TableRow>
                          <TableHead>تاریخ</TableHead>
                          <TableHead>ورودی نقدی</TableHead>
                          <TableHead>خروجی نقدی</TableHead>
                          <TableHead>خالص جریان</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {cashFlow.map((pt) => {
                          const net = pt.income - pt.expense;
                          return (
                            <TableRow key={pt.date}>
                              <TableCell className="text-sm">{pt.date}</TableCell>
                              <TableCell className="text-success tabular-nums">{formatCurrency(pt.income, activeCurrency)}</TableCell>
                              <TableCell className="text-destructive tabular-nums">{formatCurrency(pt.expense, activeCurrency)}</TableCell>
                              <TableCell className={`font-semibold tabular-nums ${net >= 0 ? "text-success" : "text-destructive"}`}>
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

          <TabsContent value="branches">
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
                    <Table>
                      <TableHeader className="bg-muted/40">
                        <TableRow>
                          <TableHead>شعبه</TableHead>
                          <TableHead>تعداد سفارش</TableHead>
                          <TableHead>درآمد</TableHead>
                          <TableHead>هزینه</TableHead>
                          <TableHead>سود خالص</TableHead>
                          <TableHead>حاشیه سود</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {branchPerf.map((bp) => {
                          const margin = bp.income > 0 ? (bp.profit / bp.income) * 100 : 0;
                          return (
                            <TableRow key={bp.branchId}>
                              <TableCell className="font-medium">{bp.branchName}</TableCell>
                              <TableCell className="tabular-nums">{new Intl.NumberFormat("fa-IR").format(bp.orders)}</TableCell>
                              <TableCell className="text-success tabular-nums">{formatCurrency(bp.income, activeCurrency)}</TableCell>
                              <TableCell className="text-destructive tabular-nums">{formatCurrency(bp.expense, activeCurrency)}</TableCell>
                              <TableCell className={`font-semibold tabular-nums ${bp.profit >= 0 ? "text-primary" : "text-destructive"}`}>
                                {formatCurrency(bp.profit, activeCurrency)}
                              </TableCell>
                              <TableCell className="tabular-nums">{margin.toFixed(1)}%</TableCell>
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
        </Tabs>
      )}
    </div>
  );
}

function Row({
  label,
  value,
  currency,
  positive,
  bold,
}: {
  label: string;
  value: number;
  currency: string;
  positive?: boolean;
  bold?: boolean;
}) {
  return (
    <div className={`flex justify-between items-center py-2 px-3 rounded-lg hover:bg-muted/30 ${bold ? "text-lg" : "text-sm"}`}>
      <span className={bold ? "font-bold" : ""}>{label}</span>
      <span className={`${bold ? "font-bold" : "font-semibold"} ${positive ? "text-success" : "text-destructive"}`}>
        {value < 0 ? "" : positive ? "+" : "-"} {formatCurrency(positive && value >= 0 ? value : Math.abs(value), currency)}
      </span>
    </div>
  );
}
