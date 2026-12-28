import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, Plus, Edit, Eye, Loader2, Globe, Monitor, Truck, PackageCheck, Store, Phone, ShoppingBag } from "lucide-react";
import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTablePagination } from "@/components/ui/data-table-pagination";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Order, OrderChannel, OrderChannelLabels, OrderPagedQuery, OrderPagedResult } from "@/types/order";
import { OrderItemsTable } from "@/components/orders/OrderItemsTable";
import { OrderService } from "@/services/order-service";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { financeKeys } from "@/hooks/use-finance";
import { CashRegister } from "@/types/finance";
import { toEnglishDigits } from "@/lib/format";
import { formatOrderPersianDate } from "@/lib/persian-date";

const OrderFormDialog = lazy(() =>
  import("@/components/orders/OrderFormDialog").then((m) => ({
    default: m.OrderFormDialog,
  }))
);

const DEFAULT_PAGE_SIZE = 20;
const PAGE_SIZE_OPTIONS = [10, 20, 50];
const ALL_ORDERS_KEY = ["orders", "paged", "all"] as const;

export default function Orders() {
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [statusFilter, setStatusFilter] = useState<"all" | Order["status"]>("all");
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [showViewDialog, setShowViewDialog] = useState(false);
  const [showFormDialog, setShowFormDialog] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [channelFilter, setChannelFilter] = useState<"all" | OrderChannel>("all");

  const debouncedSearch = useDebouncedValue(searchTerm, 300);

  const queryClient = useQueryClient();
  const refreshOrders = () => queryClient.invalidateQueries({ queryKey: ["orders"] });

  const serverQuery: OrderPagedQuery = {
    page,
    pageSize,
    search: debouncedSearch,
    status: statusFilter,
    channel: channelFilter,
  };

  // Once the backend is known to return a plain array, cache it once and filter/paginate locally.
  const clientMode = OrderService.pagingSupport === "client";
  const {
    data: ordersResult,
    isLoading: ordersLoading,
    isFetching: ordersFetching,
  } = useQuery<OrderPagedResult>({
    queryKey: clientMode ? ALL_ORDERS_KEY : ["orders", "paged", serverQuery],
    queryFn: ({ signal }) => OrderService.listPaged(clientMode ? {} : serverQuery, { signal }),
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    if (ordersResult && !ordersResult.serverPaged) {
      queryClient.setQueryData(ALL_ORDERS_KEY, ordersResult);
    }
  }, [ordersResult, queryClient]);

  const {
    data: viewOrderDetail,
    isLoading: isViewDetailLoading,
    isError: isViewDetailError,
  } = useQuery({
    queryKey: ["orders", "detail", selectedOrder?.id],
    queryFn: ({ signal }) => OrderService.getById(selectedOrder!.id, { signal }),
    enabled: showViewDialog && !!selectedOrder?.id,
  });

  const viewedOrder = useMemo(() => {
    if (!selectedOrder) return null;
    if (!viewOrderDetail) return selectedOrder;
    return {
      ...selectedOrder,
      ...viewOrderDetail,
      items:
        viewOrderDetail.items && viewOrderDetail.items.length > 0
          ? viewOrderDetail.items
          : selectedOrder.items ?? [],
    };
  }, [selectedOrder, viewOrderDetail]);

  const {
    data: editOrderDetail,
    isLoading: isEditDetailLoading,
    isError: isEditDetailError,
  } = useQuery({
    queryKey: ["orders", "detail", editingOrder?.id],
    queryFn: ({ signal }) => OrderService.getById(editingOrder!.id, { signal }),
    enabled: showFormDialog && !!editingOrder?.id,
    staleTime: 0,
  });

  const resolvedEditingOrder = useMemo(() => {
    if (!editingOrder) return null;
    if (!editOrderDetail) return editingOrder;
    return {
      ...editingOrder,
      ...editOrderDetail,
      items:
        editOrderDetail.items && editOrderDetail.items.length > 0
          ? editOrderDetail.items
          : editingOrder.items ?? [],
    };
  }, [editingOrder, editOrderDetail]);

  const serverPaged = ordersResult?.serverPaged ?? false;
  const rawOrders = useMemo(() => ordersResult?.items ?? [], [ordersResult]);

  const orderChannel = (order: Order): OrderChannel =>
    order.channel ?? (order.basketId ? "online" : "panel");

  const clientFilteredOrders = useMemo(() => {
    if (serverPaged) return rawOrders;
    const q = debouncedSearch.trim().toLowerCase();
    const normalizedQ = toEnglishDigits(q);
    return rawOrders.filter((order) => {
      if (channelFilter !== "all" && orderChannel(order) !== channelFilter) return false;
      if (statusFilter !== "all" && order.status !== statusFilter) return false;
      if (!q) return true;
      const persianDate = formatOrderPersianDate(order.orderDate ?? order.date);
      return (
        (order.id ?? "").toLowerCase().includes(q) ||
        (order.customer ?? "").toLowerCase().includes(q) ||
        toEnglishDigits(persianDate).includes(normalizedQ) ||
        (order.orderDate ?? order.date ?? "").toLowerCase().includes(q) ||
        (order.items ?? []).some((item) => (item.productName ?? "").toLowerCase().includes(q))
      );
    });
  }, [serverPaged, rawOrders, debouncedSearch, channelFilter, statusFilter]);

  const totalCount = serverPaged ? ordersResult?.totalCount ?? 0 : clientFilteredOrders.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const currentPage = Math.min(page, totalPages);
  const displayedOrders = serverPaged
    ? rawOrders
    : clientFilteredOrders.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const channelCounts = useMemo(() => {
    if (serverPaged) {
      return ordersResult?.channelCounts;
    }
    return {
      all: rawOrders.length,
      online: rawOrders.filter((o) => orderChannel(o) === "online").length,
      physical_pos: rawOrders.filter((o) => orderChannel(o) === "physical_pos").length,
      phone: rawOrders.filter((o) => orderChannel(o) === "phone").length,
      marketplace: rawOrders.filter((o) => orderChannel(o) === "marketplace").length,
      panel: rawOrders.filter((o) => orderChannel(o) === "panel").length,
    };
  }, [serverPaged, ordersResult?.channelCounts, rawOrders]);

  const getChannelBadge = (order: Order) => {
    const channel = orderChannel(order);
    switch (channel) {
      case "online":
        return (
          <Badge variant="outline" className="gap-1 bg-info/10 text-info border-info/20">
            <Globe className="h-3 w-3" />
            {OrderChannelLabels.online}
          </Badge>
        );
      case "physical_pos":
        return (
          <Badge variant="outline" className="gap-1 bg-success/10 text-success border-success/20">
            <Store className="h-3 w-3" />
            {OrderChannelLabels.physical_pos}
          </Badge>
        );
      case "phone":
        return (
          <Badge variant="outline" className="gap-1 bg-warning/10 text-warning border-warning/20">
            <Phone className="h-3 w-3" />
            {OrderChannelLabels.phone}
          </Badge>
        );
      case "marketplace":
        return (
          <Badge variant="outline" className="gap-1 bg-primary/10 text-primary border-primary/20">
            <ShoppingBag className="h-3 w-3" />
            {OrderChannelLabels.marketplace}
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="gap-1 bg-muted text-muted-foreground border-border">
            <Monitor className="h-3 w-3" />
            {OrderChannelLabels.panel}
          </Badge>
        );
    }
  };

  const handleFulfill = async (order: Order, status: Order["status"], label: string) => {
    try {
      await updateStatusMutation.mutateAsync({ id: order.id, status });
      toast.success(`سفارش ${order.id} ${label}`);
    } catch {
      toast.error("خطا در بروزرسانی وضعیت سفارش");
    }
  };

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Order["status"] }) => {
      return OrderService.update(id, { status } as any);
    },
    onSuccess: () => refreshOrders(),
  });

  const handleApproveOrder = async (order: Order) => {
    try {
      await updateStatusMutation.mutateAsync({ id: order.id, status: "approved" });
      toast.success(`سفارش ${order.id} تایید شد.`);
    } catch {
      toast.error("خطا در تایید سفارش");
    }
    setShowViewDialog(false);
    setSelectedOrder(null);
  };

  const handleRejectOrder = async () => {
    if (!selectedOrder) return;
    try {
      await updateStatusMutation.mutateAsync({ id: selectedOrder.id, status: "rejected" });
      toast.error(`سفارش ${selectedOrder.id} رد شد.`);
    } catch {
      toast.error("خطا در رد سفارش");
    }
    setShowRejectDialog(false);
    setSelectedOrder(null);
    setRejectReason("");
  };

  const handleCreateOrder = () => {
    setEditingOrder(null);
    setShowFormDialog(true);
  };

  const handleEditOrder = (order: Order) => {
    setEditingOrder(order);
    setShowFormDialog(true);
  };

  const handleViewOrder = (order: Order) => {
    setSelectedOrder(order);
    setShowViewDialog(true);
  };

  const handleSaveOrder = async (
    orderData: Omit<Order, "id" | "date" | "status">,
    options?: { idempotencyKey?: string },
  ) => {
    try {
      if (editingOrder) {
        await OrderService.update(editingOrder.id, orderData as any);
        toast.success(`سفارش ${editingOrder.id} ویرایش شد.`);
      } else {
        const created = await OrderService.create(
          {
            ...(orderData as any),
            channel: orderData.channel ?? "panel",
            branchId: orderData.branchId,
            registerId: orderData.registerId,
            cashierShiftId: orderData.cashierShiftId,
            discountCode: orderData.discountCode,
          },
          { idempotencyKey: options?.idempotencyKey },
        );
        if (orderData.discountCode) {
          queryClient.invalidateQueries({ queryKey: ["discounts"] });
        }
        const registerEntries = queryClient.getQueriesData<CashRegister[]>({
          queryKey: [...financeKeys.all, "registers"],
        });
        const cachedRegisters = registerEntries.flatMap(([, list]) => (Array.isArray(list) ? list : []));
        const targetRegisterId = created.registerId ?? orderData.registerId;
        const linkedRegister = targetRegisterId
          ? cachedRegisters.find((r) => r.id === targetRegisterId)
          : undefined;
        const resolvedBranchId = created.branchId ?? orderData.branchId;
        const hasAnyFinanceAccount =
          Boolean(linkedRegister?.financeAccountId) ||
          Boolean(created.payments?.some((p) => (p as { financeAccountId?: string }).financeAccountId));
        if (resolvedBranchId || hasAnyFinanceAccount) {
          try {
            await OrderService.syncPaymentsToFinance(
              created,
              resolvedBranchId,
              linkedRegister?.financeAccountId,
            );
          } catch (syncErr) {
            console.error("[orders] finance sync failed:", syncErr);
            toast.warning(
              `سفارش ${created.id} ثبت شد، اما ثبت خودکار تراکنش مالی ناموفق بود. لطفاً از بخش مالی بررسی کنید.`,
            );
          }
        }
        toast.success(`سفارش ${created.id} ایجاد شد.`);
      }
      refreshOrders();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "خطا در ذخیره سفارش");
      throw err;
    }
  };


  const getStatusBadge = (status: string) => {
    switch (status) {
      case "pending":
        return (
          <Badge
            variant="outline"
            className="bg-warning/10 text-warning border-warning/20"
          >
            در انتظار بررسی
          </Badge>
        );
      case "approved":
        return (
          <Badge
            variant="outline"
            className="bg-success/10 text-success border-success/20"
          >
            تایید شده
          </Badge>
        );
      case "rejected":
        return (
          <Badge
            variant="outline"
            className="bg-destructive/10 text-destructive border-destructive/20"
          >
            رد شده
          </Badge>
        );
      case "shipped":
        return (
          <Badge
            variant="outline"
            className="bg-info/10 text-info border-info/20"
          >
            ارسال شده
          </Badge>
        );
      case "delivered":
        return (
          <Badge
            variant="outline"
            className="bg-primary/10 text-primary border-primary/20"
          >
            تحویل داده شده
          </Badge>
        );
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat("fa-IR").format(price) + " تومان";
  };

  return (
    <div className="space-y-6 py-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h2 className="text-3xl font-bold tracking-tight">سفارش‌ها</h2>
        <Button onClick={handleCreateOrder}>
          <Plus className="ml-2 h-4 w-4" />
          ایجاد سفارش
        </Button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-card p-1">
          {([
            { key: "all", label: "همه سفارش‌ها" },
            { key: "online", label: "آنلاین" },
            { key: "physical_pos", label: "حضوری (POS)" },
            { key: "phone", label: "تلفنی" },
            { key: "marketplace", label: "مارکت‌پلیس" },
            { key: "panel", label: "پنل مدیریت" },
          ] as const).map((tab) => (
            <Button
              key={tab.key}
              size="sm"
              variant={channelFilter === tab.key ? "default" : "ghost"}
              onClick={() => {
                setChannelFilter(tab.key);
                setPage(1);
              }}
            >
              {tab.label}
              {(channelCounts?.[tab.key] !== undefined || (serverPaged && channelFilter === tab.key)) && (
                <Badge variant="secondary" className="mr-2">
                  {channelCounts?.[tab.key] ?? totalCount}
                </Badge>
              )}
            </Button>
          ))}
        </div>
        <Select
          value={statusFilter}
          onValueChange={(v) => {
            setStatusFilter(v as "all" | Order["status"]);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-full sm:w-44">
            <SelectValue placeholder="وضعیت سفارش" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">همه وضعیت‌ها</SelectItem>
            <SelectItem value="pending">در انتظار بررسی</SelectItem>
            <SelectItem value="approved">تایید شده</SelectItem>
            <SelectItem value="shipped">ارسال شده</SelectItem>
            <SelectItem value="delivered">تحویل داده شده</SelectItem>
            <SelectItem value="rejected">رد شده</SelectItem>
          </SelectContent>
        </Select>
        <div className="relative flex-1">
          <Search className="absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="جستجوی سفارش‌ها..."
            className="w-full pr-8"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      {ordersLoading ? (
        <div className="flex h-[50vh] items-center justify-center rounded-md border border-dashed">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : displayedOrders.length > 0 ? (
        <Card className="animate-fade-in">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>لیست سفارش‌ها</CardTitle>
            {ordersFetching && !ordersLoading && (
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="در حال به‌روزرسانی" />
            )}
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>شناسه</TableHead>
                  <TableHead>مشتری</TableHead>
                  <TableHead>منبع سفارش</TableHead>
                  <TableHead>تعداد اقلام</TableHead>
                  <TableHead>مبلغ کل</TableHead>
                  <TableHead>وضعیت</TableHead>
                  <TableHead>تاریخ</TableHead>
                  <TableHead className="text-left">عملیات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {displayedOrders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-medium">{order.id}</TableCell>
                    <TableCell>{order.customer}</TableCell>
                    <TableCell>{getChannelBadge(order)}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {order.itemCount ?? order.items?.length ?? 0} محصول
                      </Badge>
                    </TableCell>
                    <TableCell>{formatPrice(order.total)}</TableCell>
                    <TableCell>{getStatusBadge(order.status)}</TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {formatOrderPersianDate(order.orderDate ?? order.date)}
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-2 justify-end">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleViewOrder(order)}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleEditOrder(order)}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        {order.status === "approved" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="gap-1 bg-info/10 hover:bg-info/20 text-info border-info/30"
                            onClick={() => handleFulfill(order, "shipped", "برای ارسال آماده شد")}
                          >
                            <Truck className="h-4 w-4" />
                            آماده‌سازی و ارسال
                          </Button>
                        )}
                        {order.status === "shipped" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="gap-1 bg-primary/10 hover:bg-primary/20 text-primary border-primary/30"
                            onClick={() => handleFulfill(order, "delivered", "تحویل داده شد")}
                          >
                            <PackageCheck className="h-4 w-4" />
                            تحویل شد
                          </Button>
                        )}
                        {order.status === "pending" && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="bg-success/10 hover:bg-success/20 text-success border-success/30"
                              onClick={() => handleApproveOrder(order)}
                            >
                              تایید
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="bg-destructive/10 hover:bg-destructive/20 text-destructive border-destructive/30"
                              onClick={() => {
                                setSelectedOrder(order);
                                setShowRejectDialog(true);
                              }}
                            >
                              رد
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {totalCount > 0 && (
              <DataTablePagination
                pageIndex={currentPage}
                pageSize={pageSize}
                totalCount={totalCount}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                onPageChange={setPage}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
                isLoading={ordersFetching}
              />
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="flex h-[50vh] items-center justify-center rounded-md border border-dashed">
          <div className="text-center">
            <h3 className="text-lg font-medium">سفارشی یافت نشد</h3>
            <p className="text-sm text-muted-foreground">
              برای ایجاد سفارش جدید روی دکمه "ایجاد سفارش" کلیک کنید
            </p>
          </div>
        </div>
      )}

      {/* View Order Dialog */}
      <Dialog open={showViewDialog} onOpenChange={setShowViewDialog}>
        <DialogContent className="max-w-3xl" dir="rtl">
          <DialogHeader>
            <DialogTitle>جزئیات سفارش {viewedOrder?.id}</DialogTitle>
            <DialogDescription>اطلاعات کامل سفارش</DialogDescription>
          </DialogHeader>

          {viewedOrder && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    مشتری
                  </p>
                  <p className="text-sm">{viewedOrder.customer}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    تلفن
                  </p>
                  <p className="text-sm">
                    {viewedOrder.customerPhone || "-"}
                  </p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    تاریخ
                  </p>
                  <p className="text-sm tabular-nums">
                    {formatOrderPersianDate(viewedOrder.orderDate ?? viewedOrder.date, {
                      includeTime: true,
                    })}
                  </p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    وضعیت
                  </p>
                  {getStatusBadge(viewedOrder.status)}
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    منبع سفارش
                  </p>
                  {getChannelBadge(viewedOrder)}
                </div>
              </div>

              {viewedOrder.customerAddress && (
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    آدرس
                  </p>
                  <p className="text-sm">{viewedOrder.customerAddress}</p>
                </div>
              )}

              <div className="pt-2">
                <p className="mb-2 text-sm font-medium">اقلام سفارش</p>
                {isViewDetailLoading ? (
                  <div className="flex h-[100px] items-center justify-center rounded-md border border-dashed">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <>
                    {isViewDetailError && (
                      <p className="mb-2 text-xs text-destructive">
                        خطا در دریافت جزئیات کامل سفارش از سرور
                      </p>
                    )}
                    <OrderItemsTable items={viewedOrder.items ?? []} readonly />
                  </>
                )}
              </div>

              {viewedOrder.status === "pending" && (
                <div className="flex justify-end gap-2 pt-4">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setShowViewDialog(false);
                      setShowRejectDialog(true);
                    }}
                  >
                    رد سفارش
                  </Button>
                  <Button onClick={() => handleApproveOrder(viewedOrder)}>
                    تایید سفارش
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Reject Order Dialog */}
      <Dialog open={showRejectDialog} onOpenChange={setShowRejectDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>رد سفارش</DialogTitle>
            <DialogDescription>
              لطفا دلیل رد سفارش را وارد کنید.
            </DialogDescription>
          </DialogHeader>

          <Textarea
            placeholder="دلیل رد سفارش را وارد کنید..."
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            className="min-h-[100px]"
          />

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowRejectDialog(false)}
            >
              انصراف
            </Button>
            <Button
              variant="default"
              onClick={handleRejectOrder}
              disabled={!rejectReason}
            >
              تایید و رد سفارش
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create/Edit Order Dialog (lazy-loaded on first open) */}
      {showFormDialog && (
        editingOrder?.id && isEditDetailLoading && !editOrderDetail ? (
          <Dialog open={showFormDialog} onOpenChange={setShowFormDialog}>
            <DialogContent className="max-w-md" dir="rtl">
              <DialogHeader>
                <DialogTitle>در حال بارگذاری سفارش {editingOrder.id}</DialogTitle>
                <DialogDescription>در حال دریافت اقلام و جزئیات کامل سفارش...</DialogDescription>
              </DialogHeader>
              <div className="flex h-36 items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            </DialogContent>
          </Dialog>
        ) : editingOrder?.id && isEditDetailError && !editOrderDetail ? (
          <Dialog open={showFormDialog} onOpenChange={setShowFormDialog}>
            <DialogContent className="max-w-md" dir="rtl">
              <DialogHeader>
                <DialogTitle>خطا در دریافت اطلاعات سفارش</DialogTitle>
                <DialogDescription>
                  دریافت اقلام و جزئیات کامل سفارش {editingOrder.id} از سرور ناموفق بود.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={() => setShowFormDialog(false)}>
                  بستن
                </Button>
                <Button
                  onClick={() =>
                    queryClient.invalidateQueries({ queryKey: ["orders", "detail", editingOrder.id] })
                  }
                >
                  تلاش مجدد
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : (
          <Suspense
            fallback={
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/40 backdrop-blur-[1px]">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            }
          >
            <OrderFormDialog
              key={resolvedEditingOrder ? `edit-${resolvedEditingOrder.id}` : "create-order"}
              open={showFormDialog}
              onOpenChange={setShowFormDialog}
              order={resolvedEditingOrder}
              onSave={handleSaveOrder}
            />
          </Suspense>
        )
      )}
    </div>
  );
}
