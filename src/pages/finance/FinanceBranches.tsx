import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Building2, MapPin, User, Plus, Wallet, Banknote, CreditCard, Smartphone, PiggyBank, Monitor, TrendingUp, TrendingDown } from "lucide-react";
import { formatCurrency } from "@/services/finance-service";
import { Branch } from "@/types/finance";
import {
  useFinanceBranches,
  useFinanceAccounts,
  useFinanceBranchPerformance,
  useFinanceSummary,
  FinanceOverviewFilterParams,
} from "@/hooks/use-finance";
import { BranchFormDialog } from "@/components/finance/BranchFormDialog";
import { AccountFormDialog } from "@/components/finance/AccountFormDialog";
import { CashFlowChart } from "@/components/finance/CashFlowChart";
import { FinanceStatCard } from "@/components/finance/FinanceStatCard";
import { JalaliDateRangePicker } from "@/components/ui/jalali-date-range-picker";

const branchTypeLabels: Record<Branch["type"], string> = {
  supermarket: "سوپرمارکت",
  chain_store: "فروشگاه زنجیره‌ای",
  hypermarket: "هایپرمارکت",
  online: "فروشگاه آنلاین",
  warehouse: "انبار",
  headoffice: "دفتر مرکزی",
};

const accountIcons = {
  cash: Banknote,
  bank: Building2,
  gateway: CreditCard,
  wallet: Smartphone,
  petty_cash: PiggyBank,
};

export default function FinanceBranches() {
  const [branchDialogOpen, setBranchDialogOpen] = useState(false);
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [selectedBranchId, setSelectedBranchId] = useState<string | undefined>(undefined);
  const [filterBranchId, setFilterBranchId] = useState<string>("all");
  const [filterType, setFilterType] = useState<"all" | Branch["type"]>("all");
  const [dateRange, setDateRange] = useState<{ fromDate?: Date; toDate?: Date }>({});

  const filterParams: FinanceOverviewFilterParams = useMemo(
    () => ({
      branchId: filterBranchId === "all" ? undefined : filterBranchId,
      from: dateRange.fromDate ? dateRange.fromDate.toISOString() : undefined,
      to: dateRange.toDate ? dateRange.toDate.toISOString() : undefined,
    }),
    [filterBranchId, dateRange],
  );

  const { data: branches = [], isLoading: isBranchesLoading } = useFinanceBranches();
  const { data: accounts = [], isLoading: isAccountsLoading } = useFinanceAccounts();
  const { data: perf = [], isLoading: isPerfLoading } = useFinanceBranchPerformance(filterParams);
  const { data: summary, isLoading: isSummaryLoading } = useFinanceSummary(filterParams);

  const activeCurrency = summary?.currency ?? "IRR";
  const selectedBranchName = useMemo(
    () => (filterBranchId === "all" ? undefined : branches.find((b) => b.id === filterBranchId)?.name),
    [filterBranchId, branches],
  );

  const visibleBranches = useMemo(() => {
    return branches.filter((b) => {
      if (filterBranchId !== "all" && b.id !== filterBranchId) return false;
      if (filterType !== "all" && b.type !== filterType) return false;
      return true;
    });
  }, [branches, filterBranchId, filterType]);

  const loading = isBranchesLoading || isAccountsLoading || isPerfLoading;
  const maxIncome = Math.max(1, ...perf.map((p) => p.income));

  const openAccountDialogForBranch = (bId?: string) => {
    setSelectedBranchId(bId);
    setAccountDialogOpen(true);
  };

  return (
    <div className="space-y-5 animate-fade-in" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">شعبه‌ها و حساب‌های مالی</h1>
          <p className="text-sm text-muted-foreground">مدیریت مالی هر شعبه به‌صورت مستقل و گزارش تجمیعی</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" asChild>
            <Link to="/finance/pos">
              <Monitor className="h-4 w-4 ml-2" /> صندوق‌ها و شیفت POS
            </Link>
          </Button>
          <Button variant="outline" onClick={() => openAccountDialogForBranch(undefined)}>
            <Plus className="h-4 w-4 ml-2" /> افزودن حساب
          </Button>
          <Button onClick={() => setBranchDialogOpen(true)}>
            <Plus className="h-4 w-4 ml-2" /> افزودن شعبه
          </Button>
        </div>
      </div>

      {/* Branch P&L & cash-flow filter bar */}
      <Card className="p-4 border-0">
        <div className="flex flex-wrap items-center gap-3">
          <Select value={filterBranchId} onValueChange={setFilterBranchId}>
            <SelectTrigger className="w-[190px]">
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

          <Select value={filterType} onValueChange={(v) => setFilterType(v as "all" | Branch["type"])}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="نوع شعبه" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه انواع شعبه</SelectItem>
              {(Object.keys(branchTypeLabels) as Branch["type"][]).map((t) => (
                <SelectItem key={t} value={t}>
                  {branchTypeLabels[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <JalaliDateRangePicker
            fromDate={dateRange.fromDate}
            toDate={dateRange.toDate}
            onChange={setDateRange}
          />
        </div>
      </Card>

      {/* Filtered branch P&L summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <FinanceStatCard
          title="درآمد فیلترشده"
          value={isSummaryLoading ? "—" : summary ? formatCurrency(summary.totalIncome, activeCurrency) : "—"}
          icon={<TrendingUp className="h-5 w-5" />}
          gradient="from-success/15 via-success/5 to-transparent"
          accent="bg-success/20 text-success"
        />
        <FinanceStatCard
          title="هزینه فیلترشده"
          value={isSummaryLoading ? "—" : summary ? formatCurrency(summary.totalExpense, activeCurrency) : "—"}
          icon={<TrendingDown className="h-5 w-5" />}
          gradient="from-destructive/15 via-destructive/5 to-transparent"
          accent="bg-destructive/20 text-destructive"
        />
        <FinanceStatCard
          title="سود خالص"
          value={isSummaryLoading ? "—" : summary ? formatCurrency(summary.netProfit, activeCurrency) : "—"}
          icon={<Banknote className="h-5 w-5" />}
          gradient="from-primary/15 via-primary/5 to-transparent"
          accent="bg-primary/20 text-primary"
        />
        <FinanceStatCard
          title="موجودی نقد"
          value={isSummaryLoading ? "—" : summary ? formatCurrency(summary.cashOnHand, activeCurrency) : "—"}
          icon={<Wallet className="h-5 w-5" />}
          hint={selectedBranchName ? selectedBranchName : `${visibleBranches.length} شعبه`}
          gradient="from-accent/15 via-accent/5 to-transparent"
          accent="bg-accent/20 text-accent"
        />
      </div>

      {/* Filtered cash-flow chart */}
      <CashFlowChart filterParams={filterParams} branchName={selectedBranchName} />

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : visibleBranches.length === 0 ? (
        <Card className="p-10 text-center border-dashed">
          <Building2 className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
          <div className="font-medium">
            {branches.length === 0 ? "هنوز شعبه‌ای ثبت نشده است" : "شعبه‌ای با فیلتر انتخاب‌شده یافت نشد"}
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            {branches.length === 0
              ? "پس از ثبت شعبه در سرور، اطلاعات مالی آن اینجا نمایش داده می‌شود."
              : "فیلتر شعبه یا نوع شعبه را تغییر دهید."}
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleBranches.map((b) => {
            const p = perf.find((x) => x.branchId === b.id);
            const branchAccounts = accounts.filter((a) => a.branchId === b.id);
            const totalBalance = branchAccounts.reduce((s, a) => s + a.balance, 0);
            const branchCurrency = branchAccounts[0]?.currency ?? activeCurrency;
            const incomePct = p ? (p.income / maxIncome) * 100 : 0;
            const profitMargin = p && p.income > 0 ? (p.profit / p.income) * 100 : null;
            return (
              <Card key={b.id} className="p-5 border-0 hover-lift relative overflow-hidden bg-gradient-to-br from-card to-muted/20">
                <div className="absolute -top-12 -left-12 h-40 w-40 rounded-full bg-primary/5 blur-2xl" />
                <div className="relative">
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-3">
                      <div className="h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                        <Building2 className="h-6 w-6" />
                      </div>
                      <div>
                        <div className="font-semibold text-lg">{b.name}</div>
                        <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                          <span className="flex items-center gap-1"><MapPin className="h-3 w-3" /> {b.city}</span>
                          <span className="flex items-center gap-1"><User className="h-3 w-3" /> {b.manager}</span>
                        </div>
                      </div>
                    </div>
                    <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20">{branchTypeLabels[b.type] ?? b.type ?? "شعبه"}</Badge>
                  </div>

                  <div className="mt-5 grid grid-cols-3 gap-3">
                    <div className="p-3 rounded-xl bg-success/10">
                      <div className="text-xs text-muted-foreground">درآمد</div>
                      <div className="font-bold text-success text-sm mt-1">{p ? formatCurrency(p.income, branchCurrency) : "—"}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-destructive/10">
                      <div className="text-xs text-muted-foreground">هزینه</div>
                      <div className="font-bold text-destructive text-sm mt-1">{p ? formatCurrency(p.expense, branchCurrency) : "—"}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-primary/10">
                      <div className="text-xs text-muted-foreground">سود</div>
                      <div className="font-bold text-primary text-sm mt-1">{p ? formatCurrency(p.profit, branchCurrency) : "—"}</div>
                    </div>
                  </div>

                  <div className="mt-4">
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-muted-foreground">
                        سهم از کل درآمد
                        {profitMargin !== null ? ` • حاشیه سود: ${profitMargin.toFixed(1)}%` : ""}
                        {p ? ` • ${new Intl.NumberFormat("fa-IR").format(p.orders)} سفارش` : ""}
                      </span>
                      <span className="font-medium">{incomePct.toFixed(0)}%</span>
                    </div>
                    <Progress value={incomePct} className="h-2" />
                  </div>

                  <div className="mt-4 pt-4 border-t border-border/50">
                    <div className="flex items-center justify-between mb-2">
                      <div className="text-xs font-medium flex items-center gap-1"><Wallet className="h-3 w-3" /> حساب‌ها ({branchAccounts.length})</div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-1.5 text-xs text-primary"
                          onClick={() => openAccountDialogForBranch(b.id)}
                        >
                          <Plus className="h-3 w-3 ml-1" /> حساب جدید
                        </Button>
                        <div className="text-sm font-bold">{formatCurrency(totalBalance, branchCurrency)}</div>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      {branchAccounts.map((a) => {
                        const Icon = accountIcons[a.type as keyof typeof accountIcons] ?? Wallet;
                        return (
                          <div key={a.id} className="flex items-center justify-between text-xs p-2 rounded-lg bg-muted/40">
                            <div className="flex items-center gap-2">
                              <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                              <span>{a.name}</span>
                            </div>
                            <span className="font-medium">{formatCurrency(a.balance, a.currency)}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <BranchFormDialog open={branchDialogOpen} onOpenChange={setBranchDialogOpen} />
      <AccountFormDialog
        open={accountDialogOpen}
        onOpenChange={setAccountDialogOpen}
        defaultBranchId={selectedBranchId}
      />
    </div>
  );
}
