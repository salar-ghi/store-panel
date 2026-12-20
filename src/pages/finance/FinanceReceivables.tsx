import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertTriangle, CheckCircle2, Download, HandCoins, Search, Wallet } from "lucide-react";
import { toast } from "sonner";
import { formatCurrency, normalizeArApStatus } from "@/services/finance-service";
import {
  useFinanceAccounts,
  useFinanceBranches,
  useFinanceReceivables,
  useSettleReceivable,
} from "@/hooks/use-finance";
import { ArApStatus, arApStatusLabels, ReceivableItem } from "@/types/finance";
import { ArApStatusBadge, SettlementDialog, SettlementSubmitPayload } from "@/components/finance/SettlementDialog";
import { FinanceStatCard } from "@/components/finance/FinanceStatCard";
import { formatPersianDateShort } from "@/lib/persian-date";
import { notifyApiError } from "@/lib/notify-error";
import { exportToCsv } from "@/lib/export-utils";

export default function FinanceReceivables() {
  const [branchId, setBranchId] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | ArApStatus>("all");
  const [customerFilter, setCustomerFilter] = useState<string>("all");
  const [search, setSearch] = useState<string>("");
  const [selectedItem, setSelectedItem] = useState<ReceivableItem | null>(null);

  const { data: branches = [] } = useFinanceBranches();
  const { data: accounts = [] } = useFinanceAccounts();
  const { data: rawItems = [], isLoading } = useFinanceReceivables({
    branchId: branchId === "all" ? undefined : branchId,
    customerId: customerFilter === "all" ? undefined : customerFilter,
    search: search.trim() || undefined,
  });

  const settleMutation = useSettleReceivable();
  const branchMap = useMemo(() => new Map(branches.map((b) => [b.id, b.name])), [branches]);

  const customerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of rawItems) {
      if (item.customerId) {
        map.set(item.customerId, item.customerName);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [rawItems]);

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rawItems
      .map((item) => ({
        ...item,
        derivedStatus: normalizeArApStatus(
          item.status,
          item.dueDate,
          item.remainingAmount,
          item.paidAmount,
          item.isOverdue,
        ),
      }))
      .filter((item) => {
        if (branchId !== "all" && item.branchId !== branchId) return false;
        if (customerFilter !== "all" && item.customerId !== customerFilter) return false;
        if (statusFilter !== "all" && item.derivedStatus !== statusFilter) return false;
        if (!q) return true;
        return (
          item.customerName.toLowerCase().includes(q) ||
          (item.orderId?.toLowerCase().includes(q) ?? false) ||
          (item.code?.toLowerCase().includes(q) ?? false) ||
          (item.customerPhone?.toLowerCase().includes(q) ?? false)
        );
      });
  }, [rawItems, branchId, customerFilter, statusFilter, search]);

  const currency = items[0]?.currency ?? rawItems[0]?.currency ?? "IRR";
  const totalAmount = items.reduce((s, r) => s + (r.totalAmount || 0), 0);
  const totalPaid = items.reduce((s, r) => s + (r.paidAmount || 0), 0);
  const totalRemaining = items.reduce((s, r) => s + (r.remainingAmount || 0), 0);
  const overdueAmount = items
    .filter((r) => r.derivedStatus === "overdue")
    .reduce((s, r) => s + (r.remainingAmount || 0), 0);

  const handleSettle = async (payload: SettlementSubmitPayload) => {
    if (!selectedItem) return;
    try {
      await settleMutation.mutateAsync({ id: selectedItem.id, payload });
      toast.success("دریافت وجه ثبت شد و حساب‌ها و دفتر کل بروزرسانی شدند");
      setSelectedItem(null);
    } catch (err) {
      notifyApiError(err, "خطا در ثبت دریافت مطالبه مشتری");
    }
  };

  const handleExport = () => {
    if (items.length === 0) {
      toast.error("داده‌ای برای خروجی وجود ندارد");
      return;
    }
    const headers = ["کد / سفارش", "مشتری", "شعبه", "مبلغ کل", "دریافت‌شده", "مانده", "سررسید", "وضعیت"];
    const rows = items.map((r) => [
      r.code || r.orderId || r.id,
      r.customerName,
      r.branchName || (r.branchId ? branchMap.get(r.branchId) : "") || "مرکزی",
      r.totalAmount,
      r.paidAmount,
      r.remainingAmount,
      r.dueDate ? formatPersianDateShort(r.dueDate) : "—",
      arApStatusLabels[r.derivedStatus],
    ]);
    exportToCsv(`receivables-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    toast.success("فایل گزارش مطالبات استخراج شد");
  };

  return (
    <div className="space-y-5 animate-fade-in" dir="rtl">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">نسیه مشتریان (حساب‌های دریافتنی)</h1>
          <p className="text-sm text-muted-foreground">
            مدیریت مطالبات مشتریان، پیگیری سررسیدها و ثبت تسویه با بروزرسانی خودکار حساب‌ها و دفتر کل
          </p>
        </div>
        <Button variant="outline" onClick={handleExport}>
          <Download className="h-4 w-4 ml-2" /> خروجی Excel
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <FinanceStatCard
          title="کل مطالبات"
          value={isLoading ? "—" : formatCurrency(totalAmount, currency)}
          icon={<HandCoins className="h-5 w-5" />}
          gradient="from-primary/15 via-primary/5 to-transparent"
          accent="bg-primary/20 text-primary"
        />
        <FinanceStatCard
          title="دریافت‌شده"
          value={isLoading ? "—" : formatCurrency(totalPaid, currency)}
          icon={<CheckCircle2 className="h-5 w-5" />}
          gradient="from-success/15 via-success/5 to-transparent"
          accent="bg-success/20 text-success"
        />
        <FinanceStatCard
          title="مانده قابل دریافت"
          value={isLoading ? "—" : formatCurrency(totalRemaining, currency)}
          icon={<Wallet className="h-5 w-5" />}
          gradient="from-warning/15 via-warning/5 to-transparent"
          accent="bg-warning/20 text-warning"
        />
        <FinanceStatCard
          title="سررسید گذشته"
          value={isLoading ? "—" : formatCurrency(overdueAmount, currency)}
          icon={<AlertTriangle className="h-5 w-5" />}
          gradient="from-destructive/15 via-destructive/5 to-transparent"
          accent="bg-destructive/20 text-destructive"
        />
      </div>

      {/* Filters */}
      <Card className="p-4 border-0">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              className="pr-9"
              placeholder="جستجوی مشتری، سفارش یا کد..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={branchId} onValueChange={setBranchId}>
            <SelectTrigger>
              <SelectValue placeholder="همه شعب" />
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
          <Select value={customerFilter} onValueChange={setCustomerFilter}>
            <SelectTrigger>
              <SelectValue placeholder="همه مشتریان" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه مشتریان</SelectItem>
              {customerOptions.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as "all" | ArApStatus)}>
            <SelectTrigger>
              <SelectValue placeholder="همه وضعیت‌ها" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه وضعیت‌ها</SelectItem>
              <SelectItem value="open">باز</SelectItem>
              <SelectItem value="partial">پرداخت جزئی</SelectItem>
              <SelectItem value="overdue">سررسید گذشته</SelectItem>
              <SelectItem value="settled">تسویه‌شده</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      {/* Table */}
      <Card className="border-0 overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead>کد / سفارش</TableHead>
                <TableHead>مشتری</TableHead>
                <TableHead>شعبه</TableHead>
                <TableHead>مبلغ کل</TableHead>
                <TableHead>دریافت‌شده</TableHead>
                <TableHead>مانده</TableHead>
                <TableHead>سررسید</TableHead>
                <TableHead>وضعیت</TableHead>
                <TableHead className="text-left">عملیات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={9} className="p-4">
                      <Skeleton className="h-8 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-10 text-center text-muted-foreground">
                    موردی با فیلترهای انتخاب‌شده یافت نشد.
                  </TableCell>
                </TableRow>
              ) : (
                items.map((item) => (
                  <TableRow key={item.id} className="hover:bg-muted/30">
                    <TableCell className="font-mono text-xs">
                      <div>{item.code || item.orderId || item.id}</div>
                      {item.code && item.orderId && (
                        <div className="text-muted-foreground">سفارش: {item.orderId}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-sm">{item.customerName}</div>
                      {item.customerPhone && (
                        <div className="text-xs text-muted-foreground" dir="ltr">
                          {item.customerPhone}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {item.branchName || (item.branchId ? branchMap.get(item.branchId) : "") || "مرکزی"}
                    </TableCell>
                    <TableCell className="tabular-nums text-sm">
                      {formatCurrency(item.totalAmount, item.currency)}
                    </TableCell>
                    <TableCell className="tabular-nums text-sm text-success">
                      {formatCurrency(item.paidAmount, item.currency)}
                    </TableCell>
                    <TableCell className="tabular-nums text-sm font-semibold text-destructive">
                      {formatCurrency(item.remainingAmount, item.currency)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {item.dueDate ? formatPersianDateShort(item.dueDate) : "—"}
                    </TableCell>
                    <TableCell>
                      <ArApStatusBadge status={item.derivedStatus} />
                    </TableCell>
                    <TableCell className="text-left">
                      <Button
                        size="sm"
                        disabled={item.derivedStatus === "settled" || item.remainingAmount <= 0}
                        onClick={() => setSelectedItem(item)}
                      >
                        تسویه / دریافت
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {selectedItem && (
        <SettlementDialog
          key={selectedItem.id}
          open={Boolean(selectedItem)}
          onOpenChange={(v) => {
            if (!v) setSelectedItem(null);
          }}
          mode="receivable"
          counterpartyLabel={selectedItem.customerName}
          documentLabel={selectedItem.orderId ? `سفارش ${selectedItem.orderId}` : selectedItem.code}
          branchId={selectedItem.branchId}
          totalAmount={selectedItem.totalAmount}
          paidAmount={selectedItem.paidAmount}
          remainingAmount={selectedItem.remainingAmount}
          currency={selectedItem.currency}
          accounts={accounts}
          isSubmitting={settleMutation.isPending}
          onSubmit={handleSettle}
        />
      )}
    </div>
  );
}
