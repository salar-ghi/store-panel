export type Currency = "IRR" | "IRT" | "USD" | "EUR";

export type TransactionType =
  | "sale"
  | "purchase"
  | "expense"
  | "salary"
  | "bill"
  | "refund"
  | "transfer"
  | "income_other"
  | "tax";

export type TransactionStatus = "pending" | "approved" | "completed" | "rejected" | "scheduled";

export type PaymentMethod = "cash" | "card" | "bank_transfer" | "online_gateway" | "cheque" | "wallet";

export type AccountType = "cash" | "bank" | "gateway" | "wallet" | "petty_cash";

export interface Branch {
  id: string;
  name: string;
  code: string;
  type: "supermarket" | "chain_store" | "hypermarket" | "online" | "warehouse" | "headoffice";
  city?: string;
  manager?: string;
  isActive: boolean;
}

export interface FinancialAccount {
  id: string;
  name: string;
  accountNumber?: string;
  type: AccountType;
  branchId?: string;
  currency: Currency;
  balance: number;
  isActive: boolean;
}

export interface Transaction {
  id: string;
  code: string; // e.g. TX-2025-0001
  type: TransactionType;
  status: TransactionStatus;
  amount: number;
  currency: Currency;
  method: PaymentMethod;
  accountId: string;
  branchId: string;
  category?: string;
  reference?: string; // order id, supplier id, etc.
  description?: string;
  counterparty?: string; // supplier / customer / employee name
  date: string; // ISO
  createdBy?: string;
  approvedBy?: string;
  isAutomated?: boolean;
  attachments?: string[];
}

export interface RecurringBill {
  id: string;
  name: string;
  category: "utility" | "rent" | "internet" | "tax" | "insurance" | "other";
  amount: number;
  currency: Currency;
  branchId: string;
  accountId: string;
  cycle: "monthly" | "quarterly" | "yearly" | "weekly";
  nextDueDate: string;
  autoPay: boolean;
  vendor?: string;
  isActive: boolean;
}

export interface PayrollEntry {
  id: string;
  employeeId: string;
  employeeName: string;
  position?: string;
  branchId: string;
  baseSalary: number;
  bonus?: number;
  deductions?: number;
  netPay: number;
  currency: Currency;
  period: string; // e.g. "1404-02"
  status: "pending" | "paid" | "scheduled";
  paymentDate?: string;
  autoPay?: boolean;
}

export interface FinanceSummary {
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
  cashOnHand: number;
  pendingApprovals: number;
  scheduledPayments: number;
  branchCount: number;
  currency: Currency;
}

export interface BranchPerformance {
  branchId: string;
  branchName: string;
  income: number;
  expense: number;
  profit: number;
  orders: number;
}

export interface CashFlowPoint {
  date: string; // jalali label e.g. "۱۴۰۴/۰۲/۰۱"
  income: number;
  expense: number;
}

// Enterprise Double-Entry & General Ledger
export type AccountNature = "asset" | "liability" | "equity" | "revenue" | "expense";
export type AccountLevel = "group" | "general" | "subsidiary" | "detail"; // گروه، کل، معین، تفصیلی

export interface ChartOfAccount {
  id: string;
  code: string; // e.g. "10101"
  name: string;
  nature: AccountNature;
  level: AccountLevel;
  parentId?: string | null;
  debit: number;
  credit: number;
  balance: number;
  isActive: boolean;
  children?: ChartOfAccount[];
}

export interface CostCenter {
  id: string;
  code: string;
  name: string;
  branchId?: string;
  isActive: boolean;
}

export interface JournalEntryLine {
  id?: string;
  accountId: string;
  accountCode?: string;
  accountName?: string;
  costCenterId?: string;
  costCenterName?: string;
  debit: number;
  credit: number;
  description?: string;
}

export interface JournalEntry {
  id: string;
  entryNumber: string; // سند شماره
  date: string; // ISO
  description: string;
  branchId?: string;
  status: "draft" | "posted" | "approved";
  totalDebit: number;
  totalCredit: number;
  lines: JournalEntryLine[];
  createdBy?: string;
  approvedBy?: string;
  createdAt: string;
}

export interface TrialBalanceItem {
  accountCode: string;
  accountName: string;
  level: AccountLevel;
  nature: AccountNature;
  openingDebit: number;
  openingCredit: number;
  turnoverDebit: number; // گردش بدهکار
  turnoverCredit: number; // گردش بستانکار
  closingDebit: number; // مانده بدهکار
  closingCredit: number; // مانده بستانکار
}

// Multi-Store Physical POS (Cash Registers, Shifts, X/Z-Reports) & Inter-Branch Transfers
export type CashierShiftStatus = "Open" | "Closed" | "Reconciled";
export type CashShiftMovementType = "CashIn" | "CashDrop";

export interface CashRegister {
  id: string;
  tenantId: string;
  branchId: string;
  branchName?: string;
  name: string;
  code: string;
  financeAccountId: string;
  financeAccountName?: string;
  isActive: boolean;
}

export interface CreateCashRegisterRequest {
  branchId: string;
  name: string;
  code: string;
  financeAccountId: string;
  isActive?: boolean;
}

export interface CashierShift {
  id: string;
  tenantId: string;
  registerId: string;
  registerName?: string;
  branchId: string;
  branchName?: string;
  cashierUserId: string;
  openedAt: string;
  closedAt?: string;
  openingFloat: number;
  expectedCash: number;
  countedCash?: number;
  variance?: number;
  status: CashierShiftStatus;
  closingNotes?: string;
  varianceJournalEntryId?: string;
}

export interface OpenCashierShiftRequest {
  registerId: string;
  cashierUserId?: string;
  openingFloat: number;
  currency?: Currency;
}

export interface CashShiftMovementRequest {
  type: CashShiftMovementType;
  amount: number;
  currency?: Currency;
  destinationAccountId?: string;
  reason?: string;
  performedBy?: string;
}

export interface CashShiftMovement {
  id: string;
  shiftId: string;
  type: CashShiftMovementType;
  amount: number;
  currency: Currency;
  counterpartyAccountId?: string;
  journalEntryId?: string;
  reason?: string;
  performedBy?: string;
  occurredAt: string;
  expectedCashAfter: number;
}

export interface CloseCashierShiftRequest {
  countedCash: number;
  currency?: Currency;
  closingNotes?: string;
  closedBy?: string;
}

export interface ShiftReport {
  shiftId: string;
  registerId: string;
  registerName?: string;
  branchId: string;
  branchName?: string;
  cashierUserId: string;
  status: CashierShiftStatus;
  isZReport: boolean;
  openedAt: string;
  closedAt?: string;
  generatedAt: string;
  orderCount: number;
  openingFloat: number;
  cashSales: number;
  cardPosSales: number;
  walletSales: number;
  bankTransferSales: number;
  creditSales: number;
  grossSales: number;
  cashRefunds: number;
  totalRefunds: number;
  netSales: number;
  cashInTotal: number;
  cashDropTotal: number;
  expectedCash: number;
  countedCash?: number;
  variance?: number;
  varianceJournalEntryId?: string;
  closingNotes?: string;
  currency: Currency;
  movements: CashShiftMovement[];
}

export interface CreateInterBranchTransferRequest {
  sourceAccountId: string;
  destinationAccountId: string;
  amount: number;
  currency?: Currency;
  transferReference?: string;
  description?: string;
  transferDate?: string;
  idempotencyKey?: string;
}

export interface InterBranchTransfer {
  transferReference: string;
  journalEntryId: string;
  journalNumber: string;
  sourceTransactionId: string;
  destinationTransactionId: string;
  sourceAccountId: string;
  sourceBranchId?: string;
  sourceNewBalance: number;
  destinationAccountId: string;
  destinationBranchId?: string;
  destinationNewBalance: number;
  amount: number;
  currency: Currency;
  transferDate: string;
  description?: string;
}

// Customer Receivables (AR), Supplier Payables (AP) & Financial Statements
export type ArApStatus = "open" | "partial" | "overdue" | "settled";

export const arApStatusLabels: Record<ArApStatus, string> = {
  open: "باز",
  partial: "پرداخت جزئی",
  overdue: "سررسید گذشته",
  settled: "تسویه‌شده",
};

export interface ReceivableFilters {
  branchId?: string;
  customerId?: string;
  status?: string;
  search?: string;
  overdueOnly?: boolean;
  from?: string;
  to?: string;
}

export interface ReceivableItem {
  id: string;
  code?: string;
  orderId?: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  branchId?: string;
  branchName?: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  currency: Currency;
  issueDate?: string;
  dueDate?: string;
  status: string;
  isOverdue?: boolean;
  notes?: string;
}

export interface SettleReceivablePayload {
  amount: number;
  financeAccountId: string;
  paymentMethod: PaymentMethod;
  currency?: Currency;
  reference?: string;
  note?: string;
  paidAt?: string;
}

export interface PayableFilters {
  branchId?: string;
  supplierId?: string;
  status?: string;
  search?: string;
  overdueOnly?: boolean;
  from?: string;
  to?: string;
}

export interface PayableItem {
  id: string;
  code?: string;
  stockInputId?: number;
  invoiceNumber?: string;
  supplierId?: string | number;
  supplierName: string;
  branchId?: string;
  branchName?: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  currency: Currency;
  issueDate?: string;
  dueDate?: string;
  status: string;
  isOverdue?: boolean;
  notes?: string;
}

export interface PayPayablePayload {
  amount: number;
  financeAccountId: string;
  paymentMethod: PaymentMethod;
  currency?: Currency;
  reference?: string;
  note?: string;
  paidAt?: string;
}

export interface FinancialStatementParams {
  branchId?: string;
  from?: string;
  to?: string;
  asOf?: string;
}

export interface FinancialStatementLine {
  code?: string;
  name: string;
  amount: number;
  category?: string;
}

export interface IncomeStatement {
  branchId?: string;
  branchName?: string;
  from?: string;
  to?: string;
  currency: Currency;
  grossSales: number;
  salesReturns: number;
  salesDiscounts?: number;
  netSales: number;
  cogs: number;
  grossProfit: number;
  grossMarginPercent: number;
  otherIncome?: number;
  operatingExpenses: number;
  operatingExpenseLines?: FinancialStatementLine[];
  taxExpense?: number;
  netProfit: number;
  netMarginPercent?: number;
}

export interface BalanceSheet {
  branchId?: string;
  branchName?: string;
  asOf?: string;
  currency: Currency;
  assets: FinancialStatementLine[];
  totalAssets: number;
  liabilities: FinancialStatementLine[];
  totalLiabilities: number;
  equity: FinancialStatementLine[];
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  difference: number;
  isBalanced: boolean;
}
