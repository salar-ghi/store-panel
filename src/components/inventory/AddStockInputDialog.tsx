// Add Stock Input — opens a single dialog used everywhere a user needs to
// register a new batch for an EXISTING product (restock / recharge).
// Never creates a new product; product is picked from the existing catalogue.

import { useEffect, useMemo, useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, PackagePlus, Search, Calendar as CalendarIcon, AlertTriangle, Wallet, FileSpreadsheet, Loader2 } from 'lucide-react';

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { PersianDatePicker } from '@/components/ui/persian-datepicker';
import { PriceInput } from '@/components/ui/price-input';

import { ProductService } from '@/services/product-service';
import { SupplierService } from '@/services/supplier-service';
import { StorageService } from '@/services/storage-service';
import { InventoryInputService } from '@/services/inventory-input-service';
import { CreateStockInputRequest, StockInputPaymentMode } from '@/types/inventory-input';
import { toPersianDigits } from '@/lib/persian-date';
import { formatPrice } from '@/lib/format';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useFinanceAccounts, useFinanceBranches, invalidateFinanceLedgerAndStatements } from '@/hooks/use-finance';
import { cn } from '@/lib/utils';

// Currency options — identical list/labels to the product form so the two
// modules never contradict each other.
const currencies = [
  { value: 'IRT', label: 'تومان ایران (IRT)', short: 'تومان' },
  { value: 'IRR', label: 'ریال ایران (IRR)', short: 'ریال' },
  { value: 'USD', label: 'دلار آمریکا (USD)', short: 'دلار' },
  { value: 'EUR', label: 'یورو (EUR)', short: 'یورو' },
  { value: 'GBP', label: 'پوند (GBP)', short: 'پوند' },
  { value: 'AED', label: 'درهم امارات (AED)', short: 'درهم' },
];

const currencyShort = (code?: string) =>
  currencies.find((c) => c.value === (code || 'IRT'))?.short || 'تومان';

const schema = z
  .object({
    productId: z.coerce.number().int().positive({ message: 'محصول را انتخاب کنید' }),
    sku: z.string().min(1, { message: 'کد کالا (SKU) الزامی است' }),
    locationNote: z.string().min(1, { message: 'توضیح محل نگهداری الزامی است' }),
    batchNumber: z.string().min(2, { message: 'شماره سری الزامی است' }),
    quantity: z.coerce.number().positive({ message: 'تعداد باید بیشتر از صفر باشد' }),
    costPrice: z.coerce.number().nonnegative({ message: 'قیمت خرید نمی‌تواند منفی باشد' }),
    salePrice: z.coerce.number().nonnegative({ message: 'قیمت فروش نمی‌تواند منفی باشد' }),
    currency: z.string().default('IRR'),
    supplierId: z.coerce.number().int().positive().optional(),
    spaceId: z.coerce.number().int().positive().optional(),
    zoneId: z.coerce.number().int().positive().optional(),
    shelfId: z.coerce.number().int().positive().optional(),
    paymentMode: z.enum(['paid_now', 'supplier_credit']).default('paid_now'),
    branchId: z.string().optional(),
    financeAccountId: z.string().optional(),
    dueDate: z.date().optional(),
    invoiceNumber: z.string().optional(),
    receivedDate: z.date({ error: 'تاریخ ورود الزامی است' }),
    expiryDate: z.date().optional(),
    notes: z.string().optional(),
  })
  .superRefine((values, ctx) => {
    if (values.paymentMode === 'paid_now') {
      if (!values.branchId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['branchId'],
          message: 'برای پرداخت نقدی/بانکی انتخاب شعبه الزامی است',
        });
      }
      if (!values.financeAccountId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['financeAccountId'],
          message: 'برای پرداخت نقدی/بانکی انتخاب حساب مالی الزامی است',
        });
      }
    } else if (values.paymentMode === 'supplier_credit') {
      if (!values.supplierId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['supplierId'],
          message: 'برای خرید اعتباری/نسیه انتخاب تامین‌کننده الزامی است',
        });
      }
      if (!values.dueDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['dueDate'],
          message: 'برای خرید اعتباری تاریخ سررسید الزامی است',
        });
      }
      if (!values.invoiceNumber?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['invoiceNumber'],
          message: 'شماره فاکتور تامین‌کننده الزامی است',
        });
      }
    }
  });

type FormValues = z.infer<typeof schema>;

interface AddStockInputDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pre-select a product (used from low-stock alerts / product detail page) */
  defaultProductId?: number;
}

export function AddStockInputDialog({ open, onOpenChange, defaultProductId }: AddStockInputDialogProps) {
  const qc = useQueryClient();
  const [productSearch, setProductSearch] = useState('');
  const debouncedProductSearch = useDebouncedValue(productSearch, 300);

  const clientProductPaging = ProductService.pagingSupport === 'client';
  const { data: productsResult, isFetching: isFetchingProducts } = useQuery({
    queryKey: clientProductPaging
      ? ['products', 'paged', 'all']
      : ['products', 'stock-input-picker', debouncedProductSearch.trim()],
    queryFn: ({ signal }) =>
      ProductService.getPaged(
        clientProductPaging
          ? {}
          : { page: 1, pageSize: 20, search: debouncedProductSearch.trim() || undefined },
        { signal },
      ),
    placeholderData: keepPreviousData,
    enabled: open,
  });

  useEffect(() => {
    if (productsResult && !productsResult.serverPaged) {
      qc.setQueryData(['products', 'paged', 'all'], productsResult);
    }
  }, [productsResult, qc]);

  const products = useMemo(() => productsResult?.items ?? [], [productsResult]);

  const { data: defaultProductDetail } = useQuery({
    queryKey: ['product-detail', defaultProductId],
    queryFn: () => ProductService.getById(defaultProductId!),
    enabled: open && !!defaultProductId && !products.some((p) => p.id === defaultProductId),
    staleTime: 60_000,
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => SupplierService.getAll(),
    enabled: open,
  });

  const { data: spaces = [] } = useQuery({
    queryKey: ['storage', 'spaces'],
    queryFn: () => StorageService.getSpaces(),
    enabled: open,
  });

  const { data: branches = [] } = useFinanceBranches({ enabled: open });
  const { data: financeAccounts = [] } = useFinanceAccounts({ enabled: open });

  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: {
      productId: defaultProductId ?? 0,
      sku: '',
      locationNote: '',
      batchNumber: '',
      quantity: 1,
      costPrice: 0,
      salePrice: 0,
      currency: 'IRT',
      paymentMode: 'paid_now',
      branchId: '',
      financeAccountId: '',
      invoiceNumber: '',
      receivedDate: new Date(),
      notes: '',
    },
  });

  const watchedProductId = form.watch('productId');
  const watchedSpaceId = form.watch('spaceId');
  const watchedZoneId = form.watch('zoneId');
  const watchedPaymentMode = form.watch('paymentMode') as StockInputPaymentMode;
  const watchedBranchId = form.watch('branchId');
  const watchedQty = form.watch('quantity') || 0;
  const watchedCostPrice = form.watch('costPrice') || 0;
  const totalPurchaseValue = Math.round(watchedQty * watchedCostPrice);

  const availableAccounts = useMemo(
    () =>
      financeAccounts.filter(
        (a) => a.isActive !== false && (!watchedBranchId || !a.branchId || a.branchId === watchedBranchId),
      ),
    [financeAccounts, watchedBranchId],
  );

  const { data: zones = [] } = useQuery({
    queryKey: ['storage', 'zones', watchedSpaceId],
    queryFn: () => StorageService.getZones(watchedSpaceId),
    enabled: !!watchedSpaceId,
  });

  const { data: shelves = [] } = useQuery({
    queryKey: ['storage', 'shelves', watchedSpaceId, watchedZoneId],
    queryFn: () =>
      StorageService.getShelves(
        watchedZoneId ? { zoneId: watchedZoneId } : { spaceId: watchedSpaceId },
      ),
    enabled: !!watchedSpaceId,
  });

  // Auto-suggest a batch number whenever the chosen product changes
  useEffect(() => {
    if (watchedProductId && !form.getValues('batchNumber')) {
      form.setValue('batchNumber', InventoryInputService.suggestBatchNumber(watchedProductId));
    }
  }, [watchedProductId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (open && defaultProductId) {
      form.setValue('productId', defaultProductId);
      form.setValue('batchNumber', InventoryInputService.suggestBatchNumber(defaultProductId));
    }
    if (!open) {
      form.reset({
        productId: 0,
        sku: '',
        locationNote: '',
        batchNumber: '',
        quantity: 1,
        costPrice: 0,
        salePrice: 0,
        currency: 'IRT',
        paymentMode: 'paid_now',
        branchId: '',
        financeAccountId: '',
        invoiceNumber: '',
        receivedDate: new Date(),
        notes: '',
      });
      setProductSearch('');
    }
  }, [open, defaultProductId]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedProduct = useMemo(
    () =>
      products.find((p) => p.id === Number(watchedProductId)) ??
      (defaultProductDetail?.id === Number(watchedProductId) ? defaultProductDetail : undefined),
    [products, defaultProductDetail, watchedProductId],
  );
  const isExpiryDisabled = selectedProduct?.hasExpirationDate === false;

  useEffect(() => {
    if (isExpiryDisabled) {
      form.setValue('expiryDate', undefined, { shouldValidate: false });
    }
  }, [isExpiryDisabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredProducts = useMemo(() => {
    const serverPaged = productsResult?.serverPaged ?? false;
    const base = serverPaged
      ? products
      : !productSearch.trim()
        ? products.slice(0, 20)
        : products.filter((p) => p.name?.toLowerCase().includes(productSearch.toLowerCase())).slice(0, 20);
    if (selectedProduct && !base.some((p) => p.id === selectedProduct.id)) {
      return [selectedProduct, ...base];
    }
    return base;
  }, [productsResult?.serverPaged, products, productSearch, selectedProduct]);

  const currencyLabel = currencyShort(form.watch('currency'));
  const watchedShelfId = form.watch('shelfId');

  // Prefill SKU from the selected product (editable afterwards)
  useEffect(() => {
    if (!selectedProduct) return;
    const productSku =
      (selectedProduct as any).sku ||
      (selectedProduct as any).code ||
      (selectedProduct as any).barcode ||
      '';
    if (productSku && !form.getValues('sku')) form.setValue('sku', String(productSku));
  }, [selectedProduct]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the location note in sync with the chosen space / zone / shelf
  useEffect(() => {
    const space = spaces.find((s) => s.id === Number(watchedSpaceId));
    const zone = zones.find((z) => z.id === Number(watchedZoneId));
    const shelf = shelves.find((s) => s.id === Number(watchedShelfId));
    const parts = [space?.name, zone?.name, shelf?.code].filter(Boolean);
    if (parts.length) form.setValue('locationNote', parts.join(' / '));
  }, [watchedSpaceId, watchedZoneId, watchedShelfId, spaces, zones, shelves]); // eslint-disable-line react-hooks/exhaustive-deps

  const createMutation = useMutation({
    mutationFn: (payload: CreateStockInputRequest) => InventoryInputService.create(payload),
    onSuccess: () => {
      toast.success('ورود کالا با موفقیت ثبت شد');
      qc.invalidateQueries({ queryKey: ['stock-inputs'] });
      qc.invalidateQueries({ queryKey: ['stock-inputs', 'recent'] });
      qc.invalidateQueries({ queryKey: ['stock-inputs', 'expiring'] });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['product-admin-detail'] });
      invalidateFinanceLedgerAndStatements(qc);
      onOpenChange(false);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'ثبت ورود کالا با خطا مواجه شد');
    },
  });

  const onSubmit = (values: FormValues) => {
    const payload: CreateStockInputRequest = {
      productId: values.productId,
      sku: values.sku.trim(),
      locationNote: values.locationNote.trim(),
      batchNumber: values.batchNumber,
      quantity: values.quantity,
      costPrice: values.costPrice,
      salePrice: values.salePrice,
      currency: values.currency || 'IRT',
      supplierId: values.supplierId,
      spaceId: values.spaceId,
      zoneId: values.zoneId,
      shelfId: values.shelfId,
      paymentMode: values.paymentMode,
      branchId: values.branchId || undefined,
      financeAccountId: values.paymentMode === 'paid_now' ? values.financeAccountId || undefined : undefined,
      dueDate: values.paymentMode === 'supplier_credit' && values.dueDate ? values.dueDate.toISOString() : undefined,
      invoiceNumber:
        values.paymentMode === 'supplier_credit' && values.invoiceNumber?.trim()
          ? values.invoiceNumber.trim()
          : undefined,
      receivedDate: values.receivedDate.toISOString(),
      expiryDate: isExpiryDisabled ? undefined : values.expiryDate?.toISOString(),
      notes: values.notes,
    };
    createMutation.mutate(payload);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[92vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary">
              <PackagePlus className="h-5 w-5" />
            </span>
            ثبت ورود کالا به انبار
          </DialogTitle>
          <DialogDescription>
            برای شارژ مجدد یک محصول موجود، اطلاعات سری جدید را وارد کنید. محصول جدید ساخته نمی‌شود.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
            {/* Product picker */}
            <Card className="border-r-4 border-r-primary/70">
              <CardContent className="pt-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <FormLabel className="text-base">۱. محصول</FormLabel>
                  {selectedProduct && (
                    <Badge variant="secondary" className="gap-1">
                      موجودی فعلی: {toPersianDigits(selectedProduct.stockQuantity ?? 0)}
                    </Badge>
                  )}
                </div>

                <div className="relative">
                  <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="جستجوی محصول..."
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    className="pr-9 pl-9"
                  />
                  {isFetchingProducts && (
                    <Loader2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
                  )}
                </div>

                <FormField
                  control={form.control}
                  name="productId"
                  render={({ field }) => (
                    <FormItem>
                      <Select
                        onValueChange={(v) => field.onChange(Number(v))}
                        value={field.value ? String(field.value) : undefined}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="انتخاب محصول" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {filteredProducts.length === 0 && (
                            <div className="px-3 py-2 text-xs text-muted-foreground">محصولی یافت نشد</div>
                          )}
                          {filteredProducts.map((p) => (
                            <SelectItem key={p.id} value={String(p.id)}>
                              <div className="flex flex-col text-right">
                                <span className="font-medium">{p.name}</span>
                                <span className="text-xs text-muted-foreground">
                                  موجودی: {toPersianDigits(p.stockQuantity ?? 0)}
                                </span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {selectedProduct && (
                  <div className="flex items-start gap-2 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
                    <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-500" />
                    <span>
                      این یک سری <strong>جدید</strong> برای «{selectedProduct.name}» است. تاریخچه و موجودی سری‌های قبلی حفظ می‌شود.
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Batch + quantity + prices */}
            <Card>
              <CardContent className="pt-5 space-y-4">
                <div className="text-base font-medium">۲. اطلاعات سری و قیمت</div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="batchNumber"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>شماره سری</FormLabel>
                        <FormControl>
                          <Input placeholder="B-..." {...field} />
                        </FormControl>
                        <FormDescription>برای تفکیک ورودی‌های مختلف یک محصول</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="quantity"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          تعداد ورودی
                          {selectedProduct?.salesUnit?.mode && selectedProduct.salesUnit.mode !== 'piece' && (
                            <span className="text-xs text-muted-foreground ms-2">
                              (
                              {selectedProduct.salesUnit.weightUnit === 'gram' ? 'گرم' : 'کیلوگرم'})
                            </span>
                          )}
                        </FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={0}
                            step={selectedProduct?.salesUnit?.mode === 'weight' ? 0.01 : 1}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="sku"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>کد کالا (SKU)</FormLabel>
                      <FormControl>
                        <Input placeholder="مثلا IPH17PM-256" dir="ltr" {...field} />
                      </FormControl>
                      <FormDescription>
                        در صورت انتخاب محصول به‌صورت خودکار پر می‌شود و قابل ویرایش است.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="currency"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>واحد پول</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value || 'IRT'}>
                        <FormControl>
                          <SelectTrigger className="md:w-64">
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {currencies.map((c) => (
                            <SelectItem key={c.value} value={c.value}>
                              {c.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormDescription>همه قیمت‌های زیر بر اساس همین واحد ثبت می‌شوند.</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="costPrice"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>قیمت خرید (هر واحد — {currencyLabel})</FormLabel>
                        <FormControl>
                          <PriceInput
                            value={field.value}
                            onChange={field.onChange}
                            allowDecimal
                            suffix={currencyLabel}
                          />
                        </FormControl>
                        {field.value ? (
                          <FormDescription className="text-[11px]">
                            {formatPrice(field.value, currencyLabel)}
                          </FormDescription>
                        ) : null}
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="salePrice"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>قیمت فروش (هر واحد — {currencyLabel})</FormLabel>
                        <FormControl>
                          <PriceInput
                            value={field.value}
                            onChange={field.onChange}
                            allowDecimal
                            suffix={currencyLabel}
                          />
                        </FormControl>
                        {field.value ? (
                          <FormDescription className="text-[11px]">
                            {formatPrice(field.value, currencyLabel)}
                          </FormDescription>
                        ) : null}
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Supplier + location + dates */}
            <Card>
              <CardContent className="pt-5 space-y-4">
                <div className="text-base font-medium">۳. تامین‌کننده، محل نگهداری و تاریخ‌ها</div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="supplierId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>تامین‌کننده (اختیاری)</FormLabel>
                        <Select
                          onValueChange={(v) => field.onChange(v ? Number(v) : undefined)}
                          value={field.value ? String(field.value) : undefined}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="انتخاب تامین‌کننده" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {suppliers.map((s: any) => (
                              <SelectItem key={s.id} value={String(s.id)}>
                                {s.companyName || s.name || `تامین‌کننده ${s.id}`}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="spaceId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>فضای انبار (اختیاری)</FormLabel>
                        <Select
                          onValueChange={(v) => {
                            field.onChange(v ? Number(v) : undefined);
                            form.setValue('zoneId', undefined);
                            form.setValue('shelfId', undefined);
                          }}
                          value={field.value ? String(field.value) : undefined}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="انتخاب فضا" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {spaces.map((sp) => (
                              <SelectItem key={sp.id} value={String(sp.id)}>
                                {sp.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="zoneId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>زون (اختیاری)</FormLabel>
                      <Select
                        onValueChange={(v) => {
                          field.onChange(v ? Number(v) : undefined);
                          form.setValue('shelfId', undefined);
                        }}
                        value={field.value ? String(field.value) : undefined}
                        disabled={!watchedSpaceId}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder={watchedSpaceId ? 'انتخاب زون' : 'ابتدا فضا را انتخاب کنید'} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {zones.length === 0 && (
                            <div className="px-3 py-2 text-xs text-muted-foreground">زونی برای این فضا تعریف نشده است</div>
                          )}
                          {zones.map((z) => (
                            <SelectItem key={z.id} value={String(z.id)}>
                              {z.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="shelfId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>قفسه (اختیاری)</FormLabel>
                      <Select
                        onValueChange={(v) => field.onChange(v ? Number(v) : undefined)}
                        value={field.value ? String(field.value) : undefined}
                        disabled={!watchedSpaceId}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue
                              placeholder={
                                !watchedSpaceId
                                  ? 'ابتدا فضا را انتخاب کنید'
                                  : watchedZoneId
                                    ? 'انتخاب قفسه'
                                    : 'انتخاب قفسه (همه زون‌ها)'
                              }
                            />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {shelves.map((sh) => (
                            <SelectItem key={sh.id} value={String(sh.id)}>
                              {sh.code} {sh.name && `— ${sh.name}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="locationNote"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>توضیح محل نگهداری</FormLabel>
                      <FormControl>
                        <Input placeholder="مثلا انبار مرکزی / قفسه A-12" {...field} />
                      </FormControl>
                      <FormDescription>
                        با انتخاب فضا و قفسه خودکار پر می‌شود و قابل ویرایش است.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="receivedDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-1.5">
                          <CalendarIcon className="h-4 w-4 text-primary" />
                          تاریخ ورود
                        </FormLabel>
                        <FormControl>
                          <PersianDatePicker value={field.value} onChange={field.onChange} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="expiryDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-1.5">
                          <CalendarIcon className="h-4 w-4 text-muted-foreground" />
                          تاریخ انقضا (اختیاری)
                        </FormLabel>
                        <FormControl>
                          {isExpiryDisabled ? (
                            <div className="flex h-10 items-center">
                              <Badge
                                variant="secondary"
                                className="font-normal text-xs text-muted-foreground"
                              >
                                بدون تاریخ انقضا (کالای دیجیتال / غیرفاسدشدنی)
                              </Badge>
                            </div>
                          ) : (
                            <PersianDatePicker
                              value={field.value}
                              onChange={field.onChange}
                              placeholder="بدون انقضا"
                              clearable
                            />
                          )}
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="notes"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>یادداشت</FormLabel>
                      <FormControl>
                        <Textarea rows={2} placeholder="توضیحات اضافی..." {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>

            {/* Financial Settlement / Payment Mode */}
            <Card className="border-r-4 border-r-emerald-500/70">
              <CardContent className="pt-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-base font-medium">۴. روش تسویه مالی خرید</div>
                  <Badge variant="outline" className="font-semibold tabular-nums">
                    ارزش کل خرید: {formatPrice(totalPurchaseValue, currencyLabel)}
                  </Badge>
                </div>

                <FormField
                  control={form.control}
                  name="paymentMode"
                  render={({ field }) => (
                    <FormItem>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            field.onChange('paid_now');
                            form.setValue('dueDate', undefined);
                            form.setValue('invoiceNumber', '');
                          }}
                          className={cn(
                            'flex items-start gap-3 rounded-xl border p-3.5 text-right transition-all',
                            field.value === 'paid_now'
                              ? 'border-primary bg-primary/5 shadow-sm'
                              : 'border-border hover:border-primary/40 bg-card',
                          )}
                        >
                          <Wallet className="h-5 w-5 text-primary mt-0.5 shrink-0" />
                          <div>
                            <div className="font-medium text-sm">پرداخت نقدی/بانکی (Paid Now)</div>
                            <div className="text-xs text-muted-foreground mt-0.5">
                              کسر مستقیم از حساب مالی شعبه و ثبت سند خرید
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            field.onChange('supplier_credit');
                            form.setValue('financeAccountId', '');
                          }}
                          className={cn(
                            'flex items-start gap-3 rounded-xl border p-3.5 text-right transition-all',
                            field.value === 'supplier_credit'
                              ? 'border-warning bg-warning/5 shadow-sm'
                              : 'border-border hover:border-warning/40 bg-card',
                          )}
                        >
                          <FileSpreadsheet className="h-5 w-5 text-warning mt-0.5 shrink-0" />
                          <div>
                            <div className="font-medium text-sm">خرید اعتباری/نسیه از تامین‌کننده</div>
                            <div className="text-xs text-muted-foreground mt-0.5">
                              ایجاد بدهی پرداختنی (AP) با تاریخ سررسید و شماره فاکتور
                            </div>
                          </div>
                        </button>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {watchedPaymentMode === 'paid_now' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="branchId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>شعبه *</FormLabel>
                          <Select
                            onValueChange={(v) => {
                              field.onChange(v);
                              form.setValue('financeAccountId', '');
                            }}
                            value={field.value || undefined}
                          >
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="انتخاب شعبه" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {branches.map((b) => (
                                <SelectItem key={b.id} value={b.id}>
                                  {b.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="financeAccountId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>حساب مالی پرداخت‌کننده *</FormLabel>
                          <Select
                            onValueChange={field.onChange}
                            value={field.value || undefined}
                            disabled={!watchedBranchId}
                          >
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue
                                  placeholder={watchedBranchId ? 'انتخاب حساب مالی' : 'ابتدا شعبه را انتخاب کنید'}
                                />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {availableAccounts.map((a) => (
                                <SelectItem key={a.id} value={a.id}>
                                  {a.name} ({a.currency})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <FormField
                      control={form.control}
                      name="branchId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>شعبه (اختیاری)</FormLabel>
                          <Select
                            onValueChange={(v) => field.onChange(v === 'none' ? '' : v)}
                            value={field.value || 'none'}
                          >
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="انتخاب شعبه" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="none">مرکزی / سراسری</SelectItem>
                              {branches.map((b) => (
                                <SelectItem key={b.id} value={b.id}>
                                  {b.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="invoiceNumber"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>شماره فاکتور *</FormLabel>
                          <FormControl>
                            <Input placeholder="INV-1405-001" dir="ltr" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="dueDate"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="flex items-center gap-1.5">
                            <CalendarIcon className="h-4 w-4 text-warning" />
                            تاریخ سررسید *
                          </FormLabel>
                          <FormControl>
                            <PersianDatePicker
                              value={field.value}
                              onChange={field.onChange}
                              placeholder="انتخاب تاریخ سررسید"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                )}
              </CardContent>
            </Card>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                انصراف
              </Button>
              <Button type="submit" disabled={createMutation.isPending} className="gap-2">
                <Plus className="h-4 w-4" />
                {createMutation.isPending ? 'در حال ثبت...' : 'ثبت ورود کالا'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
