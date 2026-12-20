import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, Plus, Edit, Eye, Loader2, Globe, Monitor, Truck, PackageCheck, Store, Phone, ShoppingBag } from "lucide-react";
import { useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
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
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Order, OrderChannel, OrderChannelLabels } from "@/types/order";
import { OrderFormDialog } from "@/components/orders/OrderFormDialog";
import { OrderItemsTable } from "@/components/orders/OrderItemsTable";
import { OrderService } from "@/services/order-service";
import { ProductService } from "@/services/product-service";
import { CategoryService } from "@/services/category-service";
import { BrandService } from "@/services/brand-service";
import { financeKeys } from "@/hooks/use-finance";
import { CashRegister } from "@/types/finance";

export default function Orders() {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [showViewDialog, setShowViewDialog] = useState(false);
  const [showFormDialog, setShowFormDialog] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [channelFilter, setChannelFilter] = useState<"all" | OrderChannel>("all");

  const queryClient = useQueryClient();
  const refreshOrders = () => queryClient.invalidateQueries({ queryKey: ["orders"] });

  // Real data from server — no mocks anywhere.
  const { data: orders = [], isLoading: ordersLoading } = useQuery({
    queryKey: ["orders"],
    queryFn: () => OrderService.list(),
  });
  const { data: products = [] } = useQuery({
    queryKey: ["products"],
    queryFn: () => ProductService.getAll(),
    staleTime: 60 * 1000,
  });
  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: () => CategoryService.getAllCategories(),
    staleTime: 5 * 60 * 1000,
  });
  const { data: brands = [] } = useQuery({
    queryKey: ["brands"],
    queryFn: () => BrandService.getAll(),
    staleTime: 5 * 60 * 1000,
  });

  const orderChannel = (order: Order): OrderChannel =>
    order.channel ?? (order.basketId ? "online" : "panel");

  const filteredOrders = orders.filter(
    (order) =>
      (channelFilter === "all" || orderChannel(order) === channelFilter) &&
      (order.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.customer.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.items.some((item) =>
        item.productName.toLowerCase().includes(searchTerm.toLowerCase())
      ))
  );

  const channelCounts = {
    all: orders.length,
    online: orders.filter((o) => orderChannel(o) === "online").length,
    physical_pos: orders.filter((o) => orderChannel(o) === "physical_pos").length,
    phone: orders.filter((o) => orderChannel(o) === "phone").length,
    marketplace: orders.filter((o) => orderChannel(o) === "marketplace").length,
    panel: orders.filter((o) => orderChannel(o) === "panel").length,
  };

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
    orderData: Omit<Order, "id" | "date" | "status">
  ) => {
    try {
      if (editingOrder) {
        await OrderService.update(editingOrder.id, orderData as any);
        toast.success(`سفارش ${editingOrder.id} ویرایش شد.`);
      } else {
        const created = await OrderService.create({
          ...(orderData as any),
          channel: orderData.channel ?? "panel",
          branchId: orderData.branchId,
          registerId: orderData.registerId,
          cashierShiftId: orderData.cashierShiftId,
          discountCode: orderData.discountCode,
        });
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
          OrderService.syncPaymentsToFinance(
            created,
            resolvedBranchId,
            linkedRegister?.financeAccountId,
          ).catch(() => undefined);
        }
        toast.success(`سفارش ${created.id} ایجاد شد.`);
      }
      refreshOrders();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "خطا در ذخیره سفارش");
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
              onClick={() => setChannelFilter(tab.key)}
            >
              {tab.label}
              <Badge variant="secondary" className="mr-2">
                {channelCounts[tab.key]}
              </Badge>
            </Button>
          ))}
        </div>
        <div className="relative flex-1">
          <Search className="absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="جستجوی سفارش‌ها..."
            className="w-full pr-8"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      {ordersLoading ? (
        <div className="flex h-[50vh] items-center justify-center rounded-md border border-dashed">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : filteredOrders.length > 0 ? (
        <Card className="animate-fade-in">
          <CardHeader>
            <CardTitle>لیست سفارش‌ها</CardTitle>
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
                {filteredOrders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-medium">{order.id}</TableCell>
                    <TableCell>{order.customer}</TableCell>
                    <TableCell>{getChannelBadge(order)}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {order.items.length} محصول
                      </Badge>
                    </TableCell>
                    <TableCell>{formatPrice(order.total)}</TableCell>
                    <TableCell>{getStatusBadge(order.status)}</TableCell>
                    <TableCell>{order.date}</TableCell>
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
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>جزئیات سفارش {selectedOrder?.id}</DialogTitle>
            <DialogDescription>اطلاعات کامل سفارش</DialogDescription>
          </DialogHeader>

          {selectedOrder && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    مشتری
                  </p>
                  <p className="text-sm">{selectedOrder.customer}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    تلفن
                  </p>
                  <p className="text-sm">
                    {selectedOrder.customerPhone || "-"}
                  </p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    تاریخ
                  </p>
                  <p className="text-sm">{selectedOrder.date}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    وضعیت
                  </p>
                  {getStatusBadge(selectedOrder.status)}
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    منبع سفارش
                  </p>
                  {getChannelBadge(selectedOrder)}
                </div>
              </div>

              {selectedOrder.customerAddress && (
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    آدرس
                  </p>
                  <p className="text-sm">{selectedOrder.customerAddress}</p>
                </div>
              )}

              <div className="pt-2">
                <p className="mb-2 text-sm font-medium">اقلام سفارش</p>
                <OrderItemsTable items={selectedOrder.items} readonly />
              </div>

              {selectedOrder.status === "pending" && (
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
                  <Button onClick={() => handleApproveOrder(selectedOrder)}>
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

      {/* Create/Edit Order Dialog */}
      <OrderFormDialog
        open={showFormDialog}
        onOpenChange={setShowFormDialog}
        order={editingOrder}
        products={products}
        categories={categories}
        brands={brands}
        onSave={handleSaveOrder}
      />
    </div>
  );
}
