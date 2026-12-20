import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PriceInput } from "@/components/ui/price-input";
import { toast } from "sonner";
import { formatCurrency } from "@/services/finance-service";
import { ArApStatus, arApStatusLabels, Currency, FinancialAccount, PaymentMethod } from "@/types/finance";

const arApStatusClasses: Record<ArApStatus, string> = {
  open: "bg-info/10 text-info border-info/20",
  partial: "bg-warning/10 text-warning border-warning/20",
  overdue: "bg-destructive/10 text-destructive border-destructive/20",
  settled: "bg-success/10 text-success border-success/20",
};

export function ArApStatusBadge({ status }: { status: ArApStatus }) {
  return (
    <Badge variant="outline" className={arApStatusClasses[status]}>
      {arApStatusLabels[status]}
    </Badge>
  );
}

const paymentMethodLabels: Record<PaymentMethod, string> = {
  cash: "نقدی",
  card: "کارت‌خوان / کارت بانکی",
  bank_transfer: "انتقال بانکی / حواله",
  online_gateway: "درگاه آنلاین",
  cheque: "چک",
  wallet: "کیف پول",
};

export interface SettlementSubmitPayload {
  amount: number;
  financeAccountId: string;
  paymentMethod: PaymentMethod;
  currency: Currency;
  reference?: string;
  note?: string;
  paidAt: string;
}

interface SettlementDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "receivable" | "payable";
  counterpartyLabel: string;
  documentLabel?: string;
  branchId?: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  currency: Currency;
  accounts: FinancialAccount[];
  isSubmitting?: boolean;
  onSubmit: (payload: SettlementSubmitPayload) => Promise<void>;
}

export function SettlementDialog({
  open,
  onOpenChange,
  mode,
  counterpartyLabel,
  documentLabel,
  branchId,
  totalAmount,
  paidAmount,
  remainingAmount,
  currency,
  accounts,
  isSubmitting,
  onSubmit,
}: SettlementDialogProps) {
  const activeAccounts = useMemo(() => {
    const active = accounts.filter((a) => a.isActive !== false);
    if (!branchId) return active;
    const matched = active.filter((a) => a.branchId === branchId || !a.branchId);
    return matched.length > 0 ? matched : active;
  }, [accounts, branchId]);

  const [amount, setAmount] = useState<number>(() => Math.max(0, remainingAmount));
  const [financeAccountId, setFinanceAccountId] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("bank_transfer");
  const [reference, setReference] = useState<string>("");
  const [note, setNote] = useState<string>("");

  const effectiveAccountId = financeAccountId || activeAccounts[0]?.id || "";

  const remainingAfter = Math.max(0, remainingAmount - (amount || 0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || amount <= 0) {
      toast.error("مبلغ تسویه باید بزرگ‌تر از صفر باشد");
      return;
    }
    if (amount > remainingAmount) {
      toast.error("مبلغ واردشده بیشتر از مانده قابل تسویه است");
      return;
    }
    if (!effectiveAccountId) {
      toast.error("لطفاً حساب مالی را انتخاب کنید");
      return;
    }
    await onSubmit({
      amount,
      financeAccountId: effectiveAccountId,
      paymentMethod,
      currency,
      reference: reference.trim() || undefined,
      note: note.trim() || undefined,
      paidAt: new Date().toISOString(),
    });
  };

  const title = mode === "receivable" ? "دریافت و تسویه مطالبه مشتری" : "پرداخت و تسویه بدهی تامین‌کننده";
  const ctaLabel = mode === "receivable" ? "ثبت دریافت وجه" : "ثبت پرداخت بدهی";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {counterpartyLabel}
            {documentLabel ? ` — ${documentLabel}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-3 text-xs">
          <div>
            <div className="text-muted-foreground">مبلغ کل</div>
            <div className="font-semibold mt-0.5 tabular-nums">{formatCurrency(totalAmount, currency)}</div>
          </div>
          <div>
            <div className="text-muted-foreground">{mode === "receivable" ? "دریافت‌شده" : "پرداخت‌شده"}</div>
            <div className="font-semibold text-success mt-0.5 tabular-nums">{formatCurrency(paidAmount, currency)}</div>
          </div>
          <div>
            <div className="text-muted-foreground">مانده</div>
            <div className="font-bold text-destructive mt-0.5 tabular-nums">{formatCurrency(remainingAmount, currency)}</div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>مبلغ تسویه *</Label>
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0 text-xs"
                onClick={() => setAmount(Math.max(0, remainingAmount))}
              >
                تسویه کامل
              </Button>
            </div>
            <PriceInput
              value={amount || undefined}
              onChange={(n) => setAmount(n ?? 0)}
              placeholder="مبلغ"
            />
            <p className="text-xs text-muted-foreground tabular-nums">
              مانده پس از این عملیات: {formatCurrency(remainingAfter, currency)}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label>حساب مالی *</Label>
            <Select value={effectiveAccountId} onValueChange={setFinanceAccountId}>
              <SelectTrigger>
                <SelectValue placeholder="انتخاب حساب بانکی / صندوق" />
              </SelectTrigger>
              <SelectContent>
                {activeAccounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name} — {formatCurrency(a.balance, a.currency)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>روش پرداخت</Label>
            <Select value={paymentMethod} onValueChange={(v) => setPaymentMethod(v as PaymentMethod)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(paymentMethodLabels) as PaymentMethod[]).map((m) => (
                  <SelectItem key={m} value={m}>
                    {paymentMethodLabels[m]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settlement-ref">شماره پیگیری / ارجاع (اختیاری)</Label>
            <Input
              id="settlement-ref"
              dir="ltr"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="مثال: TR-984512"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settlement-note">توضیحات</Label>
            <Textarea
              id="settlement-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="توضیح تسویه حساب..."
            />
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              انصراف
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "در حال ثبت..." : ctaLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
