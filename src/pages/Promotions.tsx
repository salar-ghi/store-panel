import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Search, Percent, Plus, Loader2, Pencil, Download, Building2, Store, Globe, Target } from "lucide-react";
import { DiscountForm } from "@/components/promotions/DiscountForm";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PromotionService } from "@/services/promotion-service";
import { CategoryService } from "@/services/category-service";
import { BrandService } from "@/services/brand-service";
import { ProductService } from "@/services/product-service";
import { UserService } from "@/services/user-service";
import { useFinanceBranches } from "@/hooks/use-finance";
import { Discount, DiscountAllowedChannelLabels, normalizeDiscountScope } from "@/types/promotion";
import { formatDiscountBranchBadge, formatDiscountScopeBadge } from "@/lib/discount-eval";
import { formatPersianDateShort, toPersianDigits } from "@/lib/persian-date";
import { formatPrice } from "@/lib/format";
import { exportToCsv } from "@/lib/export-utils";
import { useToast } from "@/hooks/use-toast";

function getStatus(d: Discount): "active" | "expired" | "inactive" | "used" {
  if (!d.isActive) return "inactive";
  const now = new Date();
  if (new Date(d.endDate) < now) return "expired";
  if (d.maxUsage && d.usedCount >= d.maxUsage) return "used";
  return "active";
}

export default function Promotions() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [isDiscountFormOpen, setIsDiscountFormOpen] = useState(false);
  const [editingDiscount, setEditingDiscount] = useState<Discount | null>(null);

  const { data: discounts = [], isLoading } = useQuery({
    queryKey: ["discounts"],
    queryFn: () => PromotionService.getAllDiscounts(),
  });

  // Only fetch lookup catalogs that are actually referenced by existing discounts.
  const neededScopes = useMemo(() => {
    let categories = false;
    let brands = false;
    let products = false;
    let users = false;
    let roles = false;
    for (const d of discounts) {
      const scope = normalizeDiscountScope(d);
      if (scope.type === "categories" && scope.categoryIds?.length) categories = true;
      else if (scope.type === "brands" && scope.brandIds?.length) brands = true;
      else if (scope.type === "products" && scope.productIds?.length) products = true;
      else if (scope.type === "users" && scope.userIds?.length) users = true;
      else if (scope.type === "roles" && scope.roleIds?.length) roles = true;
    }
    return { categories, brands, products, users, roles };
  }, [discounts]);

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: () => CategoryService.getAllCategories(),
    enabled: neededScopes.categories,
    staleTime: 5 * 60 * 1000,
  });
  const { data: brands = [] } = useQuery({
    queryKey: ["brands"],
    queryFn: () => BrandService.getAll(),
    enabled: neededScopes.brands,
    staleTime: 5 * 60 * 1000,
  });
  const { data: products = [] } = useQuery({
    queryKey: ["products"],
    queryFn: () => ProductService.getAll(),
    enabled: neededScopes.products,
    staleTime: 5 * 60 * 1000,
  });
  const { data: users = [] } = useQuery({
    queryKey: ["users"],
    queryFn: () => UserService.getAllUsers(),
    enabled: neededScopes.users,
    staleTime: 5 * 60 * 1000,
  });
  const { data: roles = [] } = useQuery({
    queryKey: ["roles"],
    queryFn: () => UserService.getAllRoles(),
    enabled: neededScopes.roles,
    staleTime: 5 * 60 * 1000,
  });
  const { data: branches = [] } = useFinanceBranches();

  const lookupMaps = useMemo(
    () => ({
      categories: new Map(categories.map((c) => [c.id, c.name])),
      brands: new Map(brands.map((b) => [b.id, b.name])),
      products: new Map(products.map((p) => [p.id, p.name])),
      users: new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()])),
      roles: new Map(roles.map((r) => [r.id, r.name])),
      branches: new Map(branches.map((b) => [b.id, b.name])),
    }),
    [categories, brands, products, users, roles, branches],
  );

  const toggleActiveMutation = useMutation({
    mutationFn: (discount: Discount) =>
      PromotionService.updateDiscount(discount.id, { isActive: !discount.isActive }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["discounts"] });
      toast({
        title: updated?.isActive ? "کد تخفیف فعال شد" : "کد تخفیف غیرفعال شد",
      });
    },
    onError: () => {
      toast({
        title: "خطا در تغییر وضعیت کد تخفیف",
        variant: "destructive",
      });
    },
  });

  const filteredDiscounts = discounts.filter(
    (discount) =>
      discount.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
      discount.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (discount.description?.toLowerCase().includes(searchTerm.toLowerCase()) ?? false),
  );

  const activeCount = discounts.filter((d) => getStatus(d) === "active").length;
  const expiredCount = discounts.filter((d) => getStatus(d) === "expired").length;
  const inactiveCount = discounts.filter((d) => getStatus(d) === "inactive" || getStatus(d) === "used").length;

  const openCreate = () => {
    setEditingDiscount(null);
    setIsDiscountFormOpen(true);
  };

  const openEdit = (discount: Discount) => {
    setEditingDiscount(discount);
    setIsDiscountFormOpen(true);
  };

  const handleExport = () => {
    if (filteredDiscounts.length === 0) {
      toast({ title: "داده‌ای برای خروجی وجود ندارد", variant: "destructive" });
      return;
    }
    const headers = [
      "کد تخفیف",
      "نوع",
      "مقدار",
      "سقف تخفیف",
      "محدوده اعمال",
      "کانال مجاز",
      "شعبه",
      "استفاده شده",
      "حداکثر استفاده",
      "شروع",
      "پایان",
      "وضعیت",
    ];
    const rows = filteredDiscounts.map((d) => [
      d.code,
      d.discountType === "percentage" ? "درصدی" : "مبلغ ثابت",
      d.amount,
      d.maxDiscountAmount ?? "",
      formatDiscountScopeBadge(d, lookupMaps),
      DiscountAllowedChannelLabels[d.allowedChannel ?? "all"],
      formatDiscountBranchBadge(d.branchIds, lookupMaps.branches) ?? "همه شعب",
      d.usedCount ?? 0,
      d.maxUsage ?? "نامحدود",
      formatPersianDateShort(d.startDate),
      formatPersianDateShort(d.endDate),
      getStatus(d),
    ]);
    exportToCsv(`discounts-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    toast({ title: "فایل تخفیف‌ها با موفقیت صادر شد" });
  };

  return (
    <div className="space-y-6 py-6 animate-fade-in" dir="rtl">
      <div className="flex items-center justify-between">
        <h2 className="text-3xl font-bold tracking-tight">تخفیف‌ها</h2>
        <Button onClick={openCreate}>
          <Plus className="ml-2 h-4 w-4" /> تخفیف جدید
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="جستجوی کد تخفیف..."
            className="w-full pr-8"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-6 grid-cols-1 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              تخفیف‌های فعال
            </CardTitle>
            <CardDescription className="text-2xl font-bold">
              {toPersianDigits(activeCount)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-xs text-muted-foreground">
              {toPersianDigits(activeCount)} تخفیف از {toPersianDigits(discounts.length)} تخفیف
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              تخفیف‌های منقضی شده
            </CardTitle>
            <CardDescription className="text-2xl font-bold">
              {toPersianDigits(expiredCount)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-xs text-muted-foreground">
              {toPersianDigits(expiredCount)} تخفیف از {toPersianDigits(discounts.length)} تخفیف
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              تخفیف‌های غیرفعال / مصرف‌شده
            </CardTitle>
            <CardDescription className="text-2xl font-bold">
              {toPersianDigits(inactiveCount)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-xs text-muted-foreground">
              {toPersianDigits(inactiveCount)} تخفیف از {toPersianDigits(discounts.length)} تخفیف
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>تخفیف‌ها</CardTitle>
          <CardDescription>مدیریت کدهای تخفیف، محدوده‌ها، سقف استفاده و کانال‌های مجاز فروشگاه</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>کد تخفیف</TableHead>
                  <TableHead>مقدار و سقف</TableHead>
                  <TableHead>محدوده / کانال / شعبه</TableHead>
                  <TableHead>بازه اعتبار</TableHead>
                  <TableHead>میزان استفاده</TableHead>
                  <TableHead>وضعیت</TableHead>
                  <TableHead className="text-left">عملیات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-24 text-center">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />
                    </TableCell>
                  </TableRow>
                ) : filteredDiscounts.length > 0 ? (
                  filteredDiscounts.map((discount) => {
                    const status = getStatus(discount);
                    const scopeBadge = formatDiscountScopeBadge(discount, lookupMaps);
                    const branchBadge = formatDiscountBranchBadge(discount.branchIds, lookupMaps.branches);
                    const channel = discount.allowedChannel ?? "all";
                    const used = discount.usedCount ?? 0;
                    const max = discount.maxUsage;
                    const usagePct = max && max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 0;

                    return (
                      <TableRow key={discount.id}>
                        <TableCell>
                          <div className="font-semibold font-mono" dir="ltr">
                            {discount.code}
                          </div>
                          <div className="text-[11px] text-muted-foreground font-mono truncate max-w-[140px]">
                            {discount.id}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center font-medium">
                            {discount.discountType === "percentage" ? (
                              <>
                                <Percent className="ml-1 h-3.5 w-3.5 text-primary" />
                                {toPersianDigits(discount.amount)}٪
                              </>
                            ) : (
                              formatPrice(discount.amount)
                            )}
                          </div>
                          {discount.maxDiscountAmount ? (
                            <div className="text-[11px] text-muted-foreground mt-0.5">
                              سقف: {formatPrice(discount.maxDiscountAmount)}
                            </div>
                          ) : null}
                          {discount.minimumOrder ? (
                            <div className="text-[11px] text-muted-foreground">
                              حداقل: {formatPrice(discount.minimumOrder)}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1.5 max-w-[260px]">
                            <Badge variant="secondary" className="gap-1 text-[11px] font-normal">
                              <Target className="h-3 w-3 text-primary" />
                              {scopeBadge}
                            </Badge>
                            {channel !== "all" && (
                              <Badge variant="outline" className="gap-1 text-[11px] font-normal bg-info/10 text-info border-info/20">
                                {channel === "online" ? <Globe className="h-3 w-3" /> : <Store className="h-3 w-3" />}
                                {DiscountAllowedChannelLabels[channel]}
                              </Badge>
                            )}
                            {branchBadge && (
                              <Badge variant="outline" className="gap-1 text-[11px] font-normal bg-primary/10 text-primary border-primary/20">
                                <Building2 className="h-3 w-3" />
                                {branchBadge}
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs whitespace-nowrap">
                          <div>از: {formatPersianDateShort(discount.startDate)}</div>
                          <div className="text-muted-foreground">تا: {formatPersianDateShort(discount.endDate)}</div>
                        </TableCell>
                        <TableCell className="min-w-[140px]">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-xs tabular-nums">
                              <span>
                                {toPersianDigits(used)} / {max ? toPersianDigits(max) : "نامحدود"}
                              </span>
                              {max ? <span className="text-muted-foreground">{toPersianDigits(usagePct)}٪</span> : null}
                            </div>
                            {max ? <Progress value={usagePct} className="h-1.5" /> : null}
                            {discount.perUserMaxUsage ? (
                              <div className="text-[11px] text-muted-foreground">
                                سقف هر کاربر: {toPersianDigits(discount.perUserMaxUsage)}
                              </div>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={
                              status === "active"
                                ? "bg-success/10 text-success border-success/20"
                                : status === "expired"
                                ? "bg-destructive/10 text-destructive border-destructive/20"
                                : status === "used"
                                ? "bg-muted text-muted-foreground border-border"
                                : "bg-warning/10 text-warning border-warning/20"
                            }
                          >
                            {status === "active"
                              ? "فعال"
                              : status === "expired"
                              ? "منقضی شده"
                              : status === "used"
                              ? "تکمیل ظرفیت"
                              : "غیرفعال"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-2 justify-end">
                            <Button size="sm" variant="outline" onClick={() => openEdit(discount)}>
                              <Pencil className="h-3.5 w-3.5 ml-1" />
                              ویرایش
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={toggleActiveMutation.isPending}
                              onClick={() => toggleActiveMutation.mutate(discount)}
                              className={
                                discount.isActive
                                  ? "bg-destructive/10 hover:bg-destructive/20 text-destructive border-destructive/30"
                                  : "bg-success/10 hover:bg-success/20 text-success border-success/30"
                              }
                            >
                              {discount.isActive ? "غیرفعال" : "فعال‌سازی"}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={7} className="h-24 text-center">
                      هیچ کد تخفیفی یافت نشد.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
        <CardFooter className="flex justify-end">
          <Button variant="outline" onClick={handleExport}>
            <Download className="ml-2 h-4 w-4" />
            صادرات به اکسل
          </Button>
        </CardFooter>
      </Card>

      <DiscountForm
        key={editingDiscount?.id ?? "new-discount"}
        open={isDiscountFormOpen}
        onOpenChange={(nextOpen) => {
          setIsDiscountFormOpen(nextOpen);
          if (!nextOpen) setEditingDiscount(null);
        }}
        discount={editingDiscount}
      />
    </div>
  );
}
