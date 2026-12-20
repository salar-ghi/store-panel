import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PriceInput } from "@/components/ui/price-input";
import { FinanceStatCard } from "@/components/finance/FinanceStatCard";
import { ShiftReportDialog } from "@/components/finance/ShiftReportDialog";
import {
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  FileBarChart,
  Lock,
  Monitor,
  Pencil,
  Play,
  Plus,
  Store,
  Wallet,
  ArrowDownUp,
} from "lucide-react";
import { toast } from "sonner";
import { FinanceService, formatCurrency } from "@/services/finance-service";
import {
  useCloseShift,
  useCreateRegister,
  useCreateTransfer,
  useFinanceAccounts,
  useFinanceBranches,
  useFinanceRegisters,
  useFinanceShifts,
  useFinanceTransfers,
  useOpenShift,
  useReconcileShift,
  useRecordShiftCashMovement,
  useUpdateRegister,
} from "@/hooks/use-finance";
import {
  CashRegister,
  CashierShift,
  CashierShiftStatus,
  CashShiftMovementType,
  Currency,
  ShiftReport,
} from "@/types/finance";
import { formatPersianDateShort } from "@/lib/persian-date";
import { notifyApiError } from "@/lib/notify-error";
import { useAuthStore } from "@/store/auth-store";

const shiftStatusLabels: Record<CashierShiftStatus, string> = {
  Open: "باز",
  Closed: "بسته شده",
  Reconciled: "تسویه شده",
};

const shiftStatusClasses: Record<CashierShiftStatus, string> = {
  Open: "bg-success/10 text-success border-success/20",
  Closed: "bg-warning/10 text-warning border-warning/20",
  Reconciled: "bg-primary/10 text-primary border-primary/20",
};

function formatDateTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const time = d.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
  return `${formatPersianDateShort(d)} - ${time}`;
}

export default function FinancePosRegisters() {
  const user = useAuthStore((s) => s.user);
  const currentUserLabel = user?.id || user?.email || "";

  const [branchFilter, setBranchFilter] = useState<string>("all");
  const [shiftRegisterFilter, setShiftRegisterFilter] = useState<string>("all");
  const [shiftStatusFilter, setShiftStatusFilter] = useState<"all" | CashierShiftStatus>("all");

  const { data: branches = [] } = useFinanceBranches();
  const { data: accounts = [] } = useFinanceAccounts();
  const { data: registers = [], isLoading: isRegistersLoading } = useFinanceRegisters(branchFilter);
  const { data: allRegisters = [] } = useFinanceRegisters();
  const { data: shifts = [], isLoading: isShiftsLoading } = useFinanceShifts({
    branchId: branchFilter,
    registerId: shiftRegisterFilter,
    status: shiftStatusFilter === "all" ? undefined : shiftStatusFilter,
  });
  const { data: transfers = [], isLoading: isTransfersLoading } = useFinanceTransfers(branchFilter);

  const createRegisterMutation = useCreateRegister();
  const updateRegisterMutation = useUpdateRegister();
  const openShiftMutation = useOpenShift();
  const movementMutation = useRecordShiftCashMovement();
  const closeShiftMutation = useCloseShift();
  const reconcileMutation = useReconcileShift();
  const createTransferMutation = useCreateTransfer();

  const branchMap = useMemo(() => new Map(branches.map((b) => [b.id, b])), [branches]);
  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const registerMap = useMemo(() => new Map(allRegisters.map((r) => [r.id, r])), [allRegisters]);

  const getRegisterCurrency = (registerId?: string): Currency => {
    if (!registerId) return "IRR";
    const reg = registerMap.get(registerId);
    if (!reg) return "IRR";
    return accountMap.get(reg.financeAccountId)?.currency ?? "IRR";
  };

  // KPI metrics
  const activeRegistersCount = registers.filter((r) => r.isActive).length;
  const openShiftsCount = shifts.filter((s) => s.status === "Open").length;
  const closedUnreconciledCount = shifts.filter((s) => s.status === "Closed").length;

  // Report dialog state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [activeReport, setActiveReport] = useState<ShiftReport | null>(null);

  // Register create/edit dialog
  const [regDialogOpen, setRegDialogOpen] = useState(false);
  const [editingRegister, setEditingRegister] = useState<CashRegister | null>(null);
  const [regBranchId, setRegBranchId] = useState("");
  const [regName, setRegName] = useState("");
  const [regCode, setRegCode] = useState("");
  const [regAccountId, setRegAccountId] = useState("");
  const [regActive, setRegActive] = useState(true);

  // Open shift dialog
  const [openShiftDialogOpen, setOpenShiftDialogOpen] = useState(false);
  const [shiftRegId, setShiftRegId] = useState("");
  const [shiftCashierId, setShiftCashierId] = useState("");
  const [shiftOpeningFloat, setShiftOpeningFloat] = useState<number>(0);
  const [shiftCurrency, setShiftCurrency] = useState<Currency>("IRR");

  // Cash movement dialog
  const [movementDialogOpen, setMovementDialogOpen] = useState(false);
  const [movementShift, setMovementShift] = useState<CashierShift | null>(null);
  const [movementType, setMovementType] = useState<CashShiftMovementType>("CashIn");
  const [movementAmount, setMovementAmount] = useState<number>(0);
  const [movementCurrency, setMovementCurrency] = useState<Currency>("IRR");
  const [movementDestAccountId, setMovementDestAccountId] = useState("");
  const [movementReason, setMovementReason] = useState("");

  // Close shift dialog
  const [closeShiftDialogOpen, setCloseShiftDialogOpen] = useState(false);
  const [closingShift, setClosingShift] = useState<CashierShift | null>(null);
  const [countedCash, setCountedCash] = useState<number>(0);
  const [closingCurrency, setClosingCurrency] = useState<Currency>("IRR");
  const [closingNotes, setClosingNotes] = useState("");

  // Inter-branch transfer dialog
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [srcAccountId, setSrcAccountId] = useState("");
  const [dstAccountId, setDstAccountId] = useState("");
  const [transferAmount, setTransferAmount] = useState<number>(0);
  const [transferCurrency, setTransferCurrency] = useState<Currency>("IRR");
  const [transferRef, setTransferRef] = useState("");
  const [transferDate, setTransferDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [transferDesc, setTransferDesc] = useState("");

  const openCreateRegister = () => {
    setEditingRegister(null);
    setRegBranchId(branchFilter !== "all" ? branchFilter : "");
    setRegName("");
    setRegCode("");
    setRegAccountId("");
    setRegActive(true);
    setRegDialogOpen(true);
  };

  const openEditRegister = (reg: CashRegister) => {
    setEditingRegister(reg);
    setRegBranchId(reg.branchId);
    setRegName(reg.name);
    setRegCode(reg.code);
    setRegAccountId(reg.financeAccountId);
    setRegActive(reg.isActive);
    setRegDialogOpen(true);
  };

  const handleSaveRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regBranchId || !regName.trim() || !regCode.trim() || !regAccountId) {
      toast.error("تکمیل شعبه، نام صندوق، کد صندوق و حساب مالی الزامی است");
      return;
    }
    try {
      const payload = {
        branchId: regBranchId,
        name: regName.trim(),
        code: regCode.trim(),
        financeAccountId: regAccountId,
        isActive: regActive,
      };
      if (editingRegister) {
        const updated = await updateRegisterMutation.mutateAsync({ id: editingRegister.id, patch: payload });
        if (!updated) {
          toast.error("خطا در بروزرسانی صندوق فروش");
          return;
        }
        toast.success("صندوق فروش با موفقیت بروزرسانی شد");
      } else {
        await createRegisterMutation.mutateAsync(payload);
        toast.success("صندوق فروش جدید ایجاد شد");
      }
      setRegDialogOpen(false);
    } catch (err) {
      notifyApiError(err, "خطا در ذخیره صندوق فروش");
    }
  };

  const handleToggleRegisterActive = async (reg: CashRegister, checked: boolean) => {
    try {
      const updated = await updateRegisterMutation.mutateAsync({
        id: reg.id,
        patch: { isActive: checked },
      });
      if (!updated) {
        toast.error("خطا در تغییر وضعیت صندوق");
        return;
      }
      toast.success(checked ? "صندوق فعال شد" : "صندوق غیرفعال شد");
    } catch (err) {
      notifyApiError(err, "خطا در تغییر وضعیت صندوق");
    }
  };

  const launchOpenShift = (registerId?: string) => {
    const initialRegId = registerId ?? registers.find((r) => r.isActive)?.id ?? "";
    setShiftRegId(initialRegId);
    setShiftCashierId(currentUserLabel);
    setShiftOpeningFloat(0);
    setShiftCurrency(getRegisterCurrency(initialRegId));
    setOpenShiftDialogOpen(true);
  };

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shiftRegId) {
      toast.error("لطفاً صندوق فروش را انتخاب کنید");
      return;
    }
    if (shiftOpeningFloat < 0) {
      toast.error("موجودی اولیه صندوق نمی‌تواند منفی باشد");
      return;
    }
    try {
      await openShiftMutation.mutateAsync({
        registerId: shiftRegId,
        cashierUserId: shiftCashierId.trim() || undefined,
        openingFloat: shiftOpeningFloat,
        currency: shiftCurrency,
      });
      toast.success("شیفت صندوق‌دار با موفقیت باز شد");
      setOpenShiftDialogOpen(false);
    } catch (err) {
      notifyApiError(err, "خطا در باز کردن شیفت");
    }
  };

  const launchMovement = (shift: CashierShift) => {
    setMovementShift(shift);
    setMovementType("CashIn");
    setMovementAmount(0);
    setMovementCurrency(getRegisterCurrency(shift.registerId));
    setMovementDestAccountId("");
    setMovementReason("");
    setMovementDialogOpen(true);
  };

  const handleRecordMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movementShift) return;
    if (!movementAmount || movementAmount <= 0) {
      toast.error("مبلغ حرکت نقدی باید بزرگ‌تر از صفر باشد");
      return;
    }
    try {
      await movementMutation.mutateAsync({
        shiftId: movementShift.id,
        input: {
          type: movementType,
          amount: movementAmount,
          currency: movementCurrency,
          destinationAccountId:
            movementType === "CashDrop" && movementDestAccountId && movementDestAccountId !== "none"
              ? movementDestAccountId
              : undefined,
          reason: movementReason.trim() || undefined,
          performedBy: currentUserLabel || undefined,
        },
      });
      toast.success(movementType === "CashIn" ? "واریز نقدی ثبت شد" : "برداشت نقدی ثبت شد");
      setMovementDialogOpen(false);
    } catch (err) {
      notifyApiError(err, "خطا در ثبت حرکت نقدی شیفت");
    }
  };

  const handleViewReport = async (shiftId: string) => {
    setActiveReport(null);
    setReportLoading(true);
    setReportOpen(true);
    try {
      const report = await FinanceService.getShiftXReport(shiftId);
      setActiveReport(report);
    } catch (err) {
      setReportOpen(false);
      notifyApiError(err, "خطا در دریافت گزارش شیفت");
    } finally {
      setReportLoading(false);
    }
  };

  const launchCloseShift = (shift: CashierShift) => {
    setClosingShift(shift);
    setCountedCash(shift.expectedCash);
    setClosingCurrency(getRegisterCurrency(shift.registerId));
    setClosingNotes("");
    setCloseShiftDialogOpen(true);
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closingShift) return;
    if (countedCash < 0) {
      toast.error("مبلغ شمارش‌شده نمی‌تواند منفی باشد");
      return;
    }
    try {
      const zReport = await closeShiftMutation.mutateAsync({
        shiftId: closingShift.id,
        input: {
          countedCash,
          currency: closingCurrency,
          closingNotes: closingNotes.trim() || undefined,
          closedBy: currentUserLabel || undefined,
        },
      });
      toast.success("شیفت بسته شد و گزارش Z صادر گردید");
      setCloseShiftDialogOpen(false);
      setActiveReport(zReport);
      setReportLoading(false);
      setReportOpen(true);
    } catch (err) {
      notifyApiError(err, "خطا در بستن شیفت");
    }
  };

  const handleReconcileShift = async (shift: CashierShift) => {
    try {
      await reconcileMutation.mutateAsync(shift.id);
      toast.success("شیفت با موفقیت تسویه و مغایرت‌گیری شد");
    } catch (err) {
      notifyApiError(err, "خطا در تسویه شیفت");
    }
  };

  const launchTransfer = () => {
    setSrcAccountId("");
    setDstAccountId("");
    setTransferAmount(0);
    setTransferCurrency("IRR");
    setTransferRef("");
    setTransferDate(new Date().toISOString().slice(0, 10));
    setTransferDesc("");
    setTransferDialogOpen(true);
  };

  const handleCreateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!srcAccountId || !dstAccountId) {
      toast.error("انتخاب حساب مبدأ و حساب مقصد الزامی است");
      return;
    }
    if (srcAccountId === dstAccountId) {
      toast.error("حساب مبدأ و حساب مقصد نمی‌توانند یکسان باشند");
      return;
    }
    if (!transferAmount || transferAmount <= 0) {
      toast.error("مبلغ انتقال باید بزرگ‌تر از صفر باشد");
      return;
    }
    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `trf-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      await createTransferMutation.mutateAsync({
        sourceAccountId: srcAccountId,
        destinationAccountId: dstAccountId,
        amount: transferAmount,
        currency: transferCurrency,
        transferReference: transferRef.trim() || undefined,
        description: transferDesc.trim() || undefined,
        transferDate: transferDate ? new Date(transferDate).toISOString() : undefined,
        idempotencyKey,
      });
      toast.success("انتقال وجه بین‌شعبه‌ای با موفقیت ثبت شد");
      setTransferDialogOpen(false);
    } catch (err) {
      notifyApiError(err, "خطا در ثبت انتقال بین‌شعبه‌ای");
    }
  };

  const closeVariancePreview = closingShift ? countedCash - closingShift.expectedCash : 0;
  const registerAlreadyHasOpenShift =
    !!shiftRegId && shifts.some((s) => s.registerId === shiftRegId && s.status === "Open");

  const filteredRegAccounts = accounts.filter((a) => !regBranchId || !a.branchId || a.branchId === regBranchId);

  return (
    <div className="space-y-5 animate-fade-in" dir="rtl">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">صندوق‌های فروش، شیفت‌ها و انتقال بین‌شعبه‌ای</h1>
          <p className="text-sm text-muted-foreground">
            مدیریت صندوق‌های فیزیکی (POS)، شیفت صندوق‌داران، گزارش‌های X/Z و انتقال وجه بین شعب
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={branchFilter} onValueChange={setBranchFilter}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="فیلتر شعبه" />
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
          <Button variant="outline" onClick={launchTransfer}>
            <ArrowLeftRight className="h-4 w-4 ml-2" />
            انتقال بین‌شعبه‌ای
          </Button>
          <Button variant="outline" onClick={() => launchOpenShift()}>
            <Play className="h-4 w-4 ml-2" />
            باز کردن شیفت
          </Button>
          <Button onClick={openCreateRegister}>
            <Plus className="h-4 w-4 ml-2" />
            صندوق جدید
          </Button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <FinanceStatCard
          title="صندوق‌های فعال"
          value={new Intl.NumberFormat("fa-IR").format(activeRegistersCount)}
          hint={`از مجموع ${new Intl.NumberFormat("fa-IR").format(registers.length)} صندوق`}
          icon={<Monitor className="h-5 w-5" />}
          gradient="from-primary/15 via-primary/5 to-transparent"
          accent="bg-primary/20 text-primary"
        />
        <FinanceStatCard
          title="شیفت‌های باز"
          value={new Intl.NumberFormat("fa-IR").format(openShiftsCount)}
          hint="آماده ثبت فروش حضوری"
          icon={<Clock className="h-5 w-5" />}
          gradient="from-success/15 via-success/5 to-transparent"
          accent="bg-success/20 text-success"
        />
        <FinanceStatCard
          title="بسته‌شده (نیازمند تسویه)"
          value={new Intl.NumberFormat("fa-IR").format(closedUnreconciledCount)}
          hint="در انتظار مغایرت‌گیری نهایی"
          icon={<CheckCircle2 className="h-5 w-5" />}
          gradient="from-warning/15 via-warning/5 to-transparent"
          accent="bg-warning/20 text-warning"
        />
        <FinanceStatCard
          title="انتقال‌های بین‌شعبه‌ای"
          value={new Intl.NumberFormat("fa-IR").format(transfers.length)}
          hint="دارای سند دوبل و کد ارجاع"
          icon={<ArrowLeftRight className="h-5 w-5" />}
          gradient="from-accent/15 via-accent/5 to-transparent"
          accent="bg-accent/20 text-accent"
        />
      </div>

      {/* Tabs */}
      <Tabs defaultValue="shifts" className="space-y-4">
        <TabsList>
          <TabsTrigger value="shifts">شیفت‌های صندوق‌دار</TabsTrigger>
          <TabsTrigger value="registers">صندوق‌های فروش</TabsTrigger>
          <TabsTrigger value="transfers">انتقال وجه بین‌شعبه‌ای</TabsTrigger>
        </TabsList>

        {/* Shifts Tab */}
        <TabsContent value="shifts" className="space-y-4">
          <Card className="p-4 border-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <Select value={shiftRegisterFilter} onValueChange={setShiftRegisterFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="همه صندوق‌ها" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">همه صندوق‌ها</SelectItem>
                  {registers.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name} ({r.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={shiftStatusFilter}
                onValueChange={(v) => setShiftStatusFilter(v as "all" | CashierShiftStatus)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="همه وضعیت‌ها" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">همه وضعیت‌ها</SelectItem>
                  <SelectItem value="Open">باز</SelectItem>
                  <SelectItem value="Closed">بسته شده</SelectItem>
                  <SelectItem value="Reconciled">تسویه شده</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </Card>

          <Card className="border-0 overflow-hidden">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/40">
                  <TableRow>
                    <TableHead>صندوق / شعبه</TableHead>
                    <TableHead>صندوق‌دار</TableHead>
                    <TableHead>شروع / پایان</TableHead>
                    <TableHead>موجودی اولیه</TableHead>
                    <TableHead>نقدی مورد انتظار</TableHead>
                    <TableHead>شمارش / مغایرت</TableHead>
                    <TableHead>وضعیت</TableHead>
                    <TableHead className="text-left">عملیات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isShiftsLoading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <TableRow key={i}>
                        <TableCell colSpan={8} className="p-4">
                          <Skeleton className="h-8 w-full" />
                        </TableCell>
                      </TableRow>
                    ))
                  ) : shifts.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                        شیفتی با فیلترهای انتخاب‌شده یافت نشد.
                      </TableCell>
                    </TableRow>
                  ) : (
                    shifts.map((shift) => {
                      const currency = getRegisterCurrency(shift.registerId);
                      const branchName = shift.branchName || branchMap.get(shift.branchId)?.name || shift.branchId;
                      const registerName =
                        shift.registerName || registerMap.get(shift.registerId)?.name || shift.registerId;
                      return (
                        <TableRow key={shift.id} className="hover:bg-muted/30">
                          <TableCell>
                            <div className="font-medium text-sm">{registerName}</div>
                            <div className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                              <Store className="h-3 w-3" /> {branchName}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs font-mono">{shift.cashierUserId}</TableCell>
                          <TableCell className="text-xs">
                            <div>شروع: {formatDateTime(shift.openedAt)}</div>
                            <div className="text-muted-foreground">پایان: {formatDateTime(shift.closedAt)}</div>
                          </TableCell>
                          <TableCell className="text-sm tabular-nums">
                            {formatCurrency(shift.openingFloat, currency)}
                          </TableCell>
                          <TableCell className="text-sm font-semibold tabular-nums">
                            {formatCurrency(shift.expectedCash, currency)}
                          </TableCell>
                          <TableCell className="text-xs tabular-nums">
                            {typeof shift.countedCash === "number" ? (
                              <div>
                                <div>{formatCurrency(shift.countedCash, currency)}</div>
                                {typeof shift.variance === "number" && (
                                  <div
                                    className={
                                      shift.variance === 0
                                        ? "text-success"
                                        : shift.variance < 0
                                        ? "text-destructive font-semibold"
                                        : "text-warning font-semibold"
                                    }
                                  >
                                    مغایرت: {formatCurrency(shift.variance, currency)}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={shiftStatusClasses[shift.status]}>
                              {shiftStatusLabels[shift.status]}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap justify-end gap-1.5">
                              {shift.status === "Open" && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => launchMovement(shift)}
                                  >
                                    <ArrowDownUp className="h-3.5 w-3.5 ml-1" />
                                    حرکت نقدی
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleViewReport(shift.id)}
                                  >
                                    <FileBarChart className="h-3.5 w-3.5 ml-1" />
                                    گزارش X
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="default"
                                    onClick={() => launchCloseShift(shift)}
                                  >
                                    <Lock className="h-3.5 w-3.5 ml-1" />
                                    بستن (Z)
                                  </Button>
                                </>
                              )}
                              {shift.status === "Closed" && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleViewReport(shift.id)}
                                  >
                                    <FileBarChart className="h-3.5 w-3.5 ml-1" />
                                    گزارش
                                  </Button>
                                  <Button
                                    size="sm"
                                    onClick={() => handleReconcileShift(shift)}
                                    disabled={reconcileMutation.isPending}
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5 ml-1" />
                                    تسویه نهایی
                                  </Button>
                                </>
                              )}
                              {shift.status === "Reconciled" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleViewReport(shift.id)}
                                >
                                  <FileBarChart className="h-3.5 w-3.5 ml-1" />
                                  مشاهده گزارش
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </TabsContent>

        {/* Registers Tab */}
        <TabsContent value="registers">
          <Card className="border-0 overflow-hidden">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/40">
                  <TableRow>
                    <TableHead>نام صندوق</TableHead>
                    <TableHead>کد</TableHead>
                    <TableHead>شعبه</TableHead>
                    <TableHead>حساب مالی متصل</TableHead>
                    <TableHead>وضعیت</TableHead>
                    <TableHead className="text-left">عملیات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isRegistersLoading ? (
                    Array.from({ length: 3 }).map((_, i) => (
                      <TableRow key={i}>
                        <TableCell colSpan={6} className="p-4">
                          <Skeleton className="h-8 w-full" />
                        </TableCell>
                      </TableRow>
                    ))
                  ) : registers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                        هنوز صندوق فروشی ثبت نشده است.
                      </TableCell>
                    </TableRow>
                  ) : (
                    registers.map((reg) => {
                      const account = accountMap.get(reg.financeAccountId);
                      const branchName = reg.branchName || branchMap.get(reg.branchId)?.name || reg.branchId;
                      return (
                        <TableRow key={reg.id} className="hover:bg-muted/30">
                          <TableCell className="font-medium">{reg.name}</TableCell>
                          <TableCell className="font-mono text-xs">{reg.code}</TableCell>
                          <TableCell>{branchName}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5 text-sm">
                              <Wallet className="h-3.5 w-3.5 text-muted-foreground" />
                              <span>{reg.financeAccountName || account?.name || reg.financeAccountId}</span>
                            </div>
                            {account && (
                              <div className="text-xs text-muted-foreground mt-0.5 tabular-nums">
                                موجودی: {formatCurrency(account.balance, account.currency)}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Switch
                                checked={reg.isActive}
                                onCheckedChange={(checked) => handleToggleRegisterActive(reg, checked)}
                                disabled={updateRegisterMutation.isPending}
                              />
                              <Badge
                                variant="outline"
                                className={
                                  reg.isActive
                                    ? "bg-success/10 text-success border-success/20"
                                    : "bg-muted text-muted-foreground"
                                }
                              >
                                {reg.isActive ? "فعال" : "غیرفعال"}
                              </Badge>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={!reg.isActive}
                                onClick={() => launchOpenShift(reg.id)}
                              >
                                <Play className="h-3.5 w-3.5 ml-1" />
                                باز کردن شیفت
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openEditRegister(reg)}
                                title="ویرایش صندوق"
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </TabsContent>

        {/* Inter-Branch Transfers Tab */}
        <TabsContent value="transfers">
          <Card className="border-0 overflow-hidden">
            <div className="p-4 border-b flex items-center justify-between">
              <h3 className="font-semibold">تاریخچه انتقال‌های وجه بین‌شعبه‌ای</h3>
              <Button size="sm" onClick={launchTransfer}>
                <Plus className="h-4 w-4 ml-1" /> ثبت انتقال جدید
              </Button>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/40">
                  <TableRow>
                    <TableHead>کد ارجاع / سند</TableHead>
                    <TableHead>مبدأ</TableHead>
                    <TableHead>مقصد</TableHead>
                    <TableHead>مبلغ</TableHead>
                    <TableHead>تاریخ انتقال</TableHead>
                    <TableHead>شرح</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isTransfersLoading ? (
                    Array.from({ length: 3 }).map((_, i) => (
                      <TableRow key={i}>
                        <TableCell colSpan={6} className="p-4">
                          <Skeleton className="h-8 w-full" />
                        </TableCell>
                      </TableRow>
                    ))
                  ) : transfers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                        انتقال وجه بین‌شعبه‌ای ثبت نشده است.
                      </TableCell>
                    </TableRow>
                  ) : (
                    transfers.map((tr) => {
                      const srcAcc = accountMap.get(tr.sourceAccountId);
                      const dstAcc = accountMap.get(tr.destinationAccountId);
                      const srcBranch = tr.sourceBranchId ? branchMap.get(tr.sourceBranchId)?.name : undefined;
                      const dstBranch = tr.destinationBranchId ? branchMap.get(tr.destinationBranchId)?.name : undefined;
                      return (
                        <TableRow key={`${tr.journalEntryId}-${tr.transferReference}`} className="hover:bg-muted/30">
                          <TableCell className="text-xs font-mono">
                            <div>{tr.transferReference}</div>
                            <div className="text-muted-foreground">سند: {tr.journalNumber}</div>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-medium">{srcAcc?.name || tr.sourceAccountId}</div>
                            <div className="text-muted-foreground">{srcBranch || "—"}</div>
                            <div className="text-muted-foreground tabular-nums">
                              مانده جدید: {formatCurrency(tr.sourceNewBalance, tr.currency)}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-medium">{dstAcc?.name || tr.destinationAccountId}</div>
                            <div className="text-muted-foreground">{dstBranch || "—"}</div>
                            <div className="text-muted-foreground tabular-nums">
                              مانده جدید: {formatCurrency(tr.destinationNewBalance, tr.currency)}
                            </div>
                          </TableCell>
                          <TableCell className="font-semibold tabular-nums text-primary">
                            {formatCurrency(tr.amount, tr.currency)}
                          </TableCell>
                          <TableCell className="text-xs">{formatDateTime(tr.transferDate)}</TableCell>
                          <TableCell className="text-xs text-muted-foreground max-w-[200px] truncate">
                            {tr.description || "—"}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Register Form Dialog */}
      <Dialog open={regDialogOpen} onOpenChange={setRegDialogOpen}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingRegister ? "ویرایش صندوق فروش" : "افزودن صندوق فروش جدید"}</DialogTitle>
            <DialogDescription>صندوق فیزیکی را به شعبه و حساب مالی مربوطه متصل کنید.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveRegister} className="space-y-4">
            <div className="space-y-1.5">
              <Label>شعبه *</Label>
              <Select
                value={regBranchId}
                onValueChange={(v) => {
                  setRegBranchId(v);
                  setRegAccountId("");
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="انتخاب شعبه" />
                </SelectTrigger>
                <SelectContent>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="reg-name">نام صندوق *</Label>
                <Input
                  id="reg-name"
                  placeholder="صندوق ۱ - ورودی"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reg-code">کد صندوق *</Label>
                <Input
                  id="reg-code"
                  placeholder="POS-01"
                  value={regCode}
                  onChange={(e) => setRegCode(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>حساب مالی متصل *</Label>
              <Select value={regAccountId} onValueChange={setRegAccountId}>
                <SelectTrigger>
                  <SelectValue placeholder="انتخاب حساب صندوق / نقدی" />
                </SelectTrigger>
                <SelectContent>
                  {filteredRegAccounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40">
              <span className="text-sm">صندوق فعال باشد</span>
              <Switch checked={regActive} onCheckedChange={setRegActive} />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setRegDialogOpen(false)}>
                انصراف
              </Button>
              <Button
                type="submit"
                disabled={createRegisterMutation.isPending || updateRegisterMutation.isPending}
              >
                {editingRegister ? "ذخیره تغییرات" : "ثبت صندوق"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Open Shift Dialog */}
      <Dialog open={openShiftDialogOpen} onOpenChange={setOpenShiftDialogOpen}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader>
            <DialogTitle>باز کردن شیفت جدید صندوق‌دار</DialogTitle>
            <DialogDescription>صندوق و موجودی تنخواه ابتدای شیفت را مشخص کنید.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleOpenShift} className="space-y-4">
            <div className="space-y-1.5">
              <Label>صندوق فروش *</Label>
              <Select
                value={shiftRegId}
                onValueChange={(v) => {
                  setShiftRegId(v);
                  setShiftCurrency(getRegisterCurrency(v));
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="انتخاب صندوق فعال" />
                </SelectTrigger>
                <SelectContent>
                  {allRegisters
                    .filter((r) => r.isActive)
                    .map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.name} ({r.branchName || branchMap.get(r.branchId)?.name || r.branchId})
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              {registerAlreadyHasOpenShift && (
                <p className="text-xs text-warning">
                  این صندوق هم‌اکنون دارای یک شیفت باز است. ابتدا شیفت قبلی را ببندید.
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="shift-cashier">شناسه / نام صندوق‌دار (اختیاری)</Label>
              <Input
                id="shift-cashier"
                value={shiftCashierId}
                onChange={(e) => setShiftCashierId(e.target.value)}
                placeholder="در صورت خالی بودن، کاربر جاری ثبت می‌شود"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>موجودی اولیه صندوق *</Label>
                <PriceInput
                  value={shiftOpeningFloat}
                  onChange={(n) => setShiftOpeningFloat(n ?? 0)}
                  placeholder="0"
                />
              </div>
              <div className="space-y-1.5">
                <Label>واحد پول</Label>
                <Select value={shiftCurrency} onValueChange={(v) => setShiftCurrency(v as Currency)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="IRR">ریال (IRR)</SelectItem>
                    <SelectItem value="IRT">تومان (IRT)</SelectItem>
                    <SelectItem value="USD">دلار (USD)</SelectItem>
                    <SelectItem value="EUR">یورو (EUR)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setOpenShiftDialogOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" disabled={openShiftMutation.isPending}>
                {openShiftMutation.isPending ? "در حال باز کردن..." : "شروع شیفت"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Cash Movement Dialog */}
      <Dialog open={movementDialogOpen} onOpenChange={setMovementDialogOpen}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader>
            <DialogTitle>ثبت حرکت نقدی شیفت</DialogTitle>
            <DialogDescription>
              {movementShift
                ? `موجودی نقدی مورد انتظار فعلی: ${formatCurrency(
                    movementShift.expectedCash,
                    getRegisterCurrency(movementShift.registerId),
                  )}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordMovement} className="space-y-4">
            <div className="space-y-1.5">
              <Label>نوع حرکت نقدی</Label>
              <Select value={movementType} onValueChange={(v) => setMovementType(v as CashShiftMovementType)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CashIn">واریز نقدی به صندوق (Cash In)</SelectItem>
                  <SelectItem value="CashDrop">برداشت / انتقال به گاوصندوق (Cash Drop)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>مبلغ *</Label>
                <PriceInput
                  value={movementAmount || undefined}
                  onChange={(n) => setMovementAmount(n ?? 0)}
                  placeholder="مبلغ"
                />
              </div>
              <div className="space-y-1.5">
                <Label>واحد پول</Label>
                <Select value={movementCurrency} onValueChange={(v) => setMovementCurrency(v as Currency)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="IRR">ریال (IRR)</SelectItem>
                    <SelectItem value="IRT">تومان (IRT)</SelectItem>
                    <SelectItem value="USD">دلار (USD)</SelectItem>
                    <SelectItem value="EUR">یورو (EUR)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {movementType === "CashDrop" && (
              <div className="space-y-1.5">
                <Label>حساب مقصد (اختیاری)</Label>
                <Select value={movementDestAccountId} onValueChange={setMovementDestAccountId}>
                  <SelectTrigger>
                    <SelectValue placeholder="گاوصندوق / بدون انتقال حساب" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">ثبت بدون حساب مقصد مشخص</SelectItem>
                    {accounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name} ({a.currency})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="mov-reason">دلیل / توضیحات</Label>
              <Textarea
                id="mov-reason"
                value={movementReason}
                onChange={(e) => setMovementReason(e.target.value)}
                rows={2}
                placeholder="مثال: انتقال مازاد نقدی به گاوصندوق شعبه"
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setMovementDialogOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" disabled={movementMutation.isPending}>
                {movementMutation.isPending ? "در حال ثبت..." : "ثبت حرکت نقدی"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Close Shift Dialog */}
      <Dialog open={closeShiftDialogOpen} onOpenChange={setCloseShiftDialogOpen}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader>
            <DialogTitle>بستن شیفت و صدور گزارش Z</DialogTitle>
            <DialogDescription>
              مبلغ واقعی شمارش‌شده داخل کشوی صندوق را وارد کنید تا مغایرت محاسبه شود.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCloseShift} className="space-y-4">
            {closingShift && (
              <div className="rounded-lg bg-muted/40 p-3 text-sm flex items-center justify-between">
                <span className="text-muted-foreground">موجودی نقدی مورد انتظار:</span>
                <span className="font-bold tabular-nums">
                  {formatCurrency(closingShift.expectedCash, closingCurrency)}
                </span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>نقدی شمارش‌شده *</Label>
                <PriceInput
                  value={countedCash}
                  onChange={(n) => setCountedCash(n ?? 0)}
                  placeholder="0"
                />
              </div>
              <div className="space-y-1.5">
                <Label>واحد پول</Label>
                <Select value={closingCurrency} onValueChange={(v) => setClosingCurrency(v as Currency)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="IRR">ریال (IRR)</SelectItem>
                    <SelectItem value="IRT">تومان (IRT)</SelectItem>
                    <SelectItem value="USD">دلار (USD)</SelectItem>
                    <SelectItem value="EUR">یورو (EUR)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {closingShift && (
              <div
                className={`p-3 rounded-lg text-sm font-semibold flex items-center justify-between ${
                  closeVariancePreview === 0
                    ? "bg-success/10 text-success"
                    : closeVariancePreview < 0
                    ? "bg-destructive/10 text-destructive"
                    : "bg-warning/10 text-warning"
                }`}
              >
                <span>
                  {closeVariancePreview === 0
                    ? "بدون مغایرت (تراز)"
                    : closeVariancePreview < 0
                    ? "کسری پیش‌بینی‌شده"
                    : "اضافه پیش‌بینی‌شده"}
                </span>
                <span dir="ltr" className="tabular-nums">
                  {formatCurrency(closeVariancePreview, closingCurrency)}
                </span>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="close-notes">یادداشت پایان شیفت</Label>
              <Textarea
                id="close-notes"
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                rows={2}
                placeholder="توضیح درباره مغایرت یا وضعیت تحویل صندوق..."
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setCloseShiftDialogOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" disabled={closeShiftMutation.isPending}>
                {closeShiftMutation.isPending ? "در حال بستن..." : "بستن شیفت و صدور Z-Report"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Inter-Branch Transfer Dialog */}
      <Dialog open={transferDialogOpen} onOpenChange={setTransferDialogOpen}>
        <DialogContent dir="rtl" className="max-w-lg">
          <DialogHeader>
            <DialogTitle>ثبت انتقال وجه بین‌شعبه‌ای</DialogTitle>
            <DialogDescription>
              سند حسابداری دوبل و تراکنش‌های مبدأ/مقصد به‌صورت اتمیک صادر می‌شوند.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateTransfer} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>حساب مبدأ *</Label>
                <Select value={srcAccountId} onValueChange={setSrcAccountId}>
                  <SelectTrigger>
                    <SelectValue placeholder="انتخاب حساب مبدأ" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name} — {a.branchId ? branchMap.get(a.branchId)?.name ?? a.branchId : "مرکزی"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>حساب مقصد *</Label>
                <Select value={dstAccountId} onValueChange={setDstAccountId}>
                  <SelectTrigger>
                    <SelectValue placeholder="انتخاب حساب مقصد" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name} — {a.branchId ? branchMap.get(a.branchId)?.name ?? a.branchId : "مرکزی"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>مبلغ انتقال *</Label>
                <PriceInput
                  value={transferAmount || undefined}
                  onChange={(n) => setTransferAmount(n ?? 0)}
                  placeholder="مبلغ"
                />
              </div>
              <div className="space-y-1.5">
                <Label>واحد پول</Label>
                <Select value={transferCurrency} onValueChange={(v) => setTransferCurrency(v as Currency)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="IRR">ریال (IRR)</SelectItem>
                    <SelectItem value="IRT">تومان (IRT)</SelectItem>
                    <SelectItem value="USD">دلار (USD)</SelectItem>
                    <SelectItem value="EUR">یورو (EUR)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="trf-ref">کد ارجاع (اختیاری)</Label>
                <Input
                  id="trf-ref"
                  value={transferRef}
                  onChange={(e) => setTransferRef(e.target.value)}
                  placeholder="TRF-1404-001"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="trf-date">تاریخ انتقال</Label>
                <Input
                  id="trf-date"
                  type="date"
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="trf-desc">شرح انتقال</Label>
              <Textarea
                id="trf-desc"
                value={transferDesc}
                onChange={(e) => setTransferDesc(e.target.value)}
                rows={2}
                placeholder="مثال: انتقال نقدی پایان روز از شعبه ولیعصر به دفتر مرکزی"
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setTransferDialogOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" disabled={createTransferMutation.isPending}>
                {createTransferMutation.isPending ? "در حال ثبت..." : "ثبت انتقال بین‌شعبه‌ای"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* X/Z Report Dialog */}
      <ShiftReportDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        report={activeReport}
        loading={reportLoading}
      />
    </div>
  );
}
