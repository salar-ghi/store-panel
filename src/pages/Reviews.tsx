import { useState } from "react";
import { Link } from "react-router-dom";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  MessageSquare,
  MessageSquareReply,
  RefreshCw,
  Search,
  Star,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DataTablePagination } from "@/components/ui/data-table-pagination";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { formatPersianNumber } from "@/lib/format";
import { formatPersianDate } from "@/lib/persian-date";
import { cn } from "@/lib/utils";
import { ReviewService, reviewKeys } from "@/services/review-service";
import {
  AdminReviewsPagedResult,
  ModerateReviewRequest,
  ProductReview,
  ReviewStatus,
  ReviewStatusFilter,
} from "@/types/review";

const DEFAULT_PAGE_SIZE = 20;
const PAGE_SIZE_OPTIONS = [10, 20, 50];
const EXPAND_CHAR_LIMIT = 140;

const STATUS_TABS: { key: ReviewStatusFilter; label: string }[] = [
  { key: "Pending", label: "در انتظار تایید" },
  { key: "Approved", label: "تایید شده" },
  { key: "Rejected", label: "رد شده" },
  { key: "All", label: "همه" },
];

const STATUS_META: Record<
  ReviewStatus,
  { label: string; className: string; icon: typeof Clock }
> = {
  Pending: {
    label: "در انتظار تایید",
    className: "bg-warning/15 text-warning border-warning/30",
    icon: Clock,
  },
  Approved: {
    label: "تایید شده",
    className: "bg-success/10 text-success border-success/25",
    icon: CheckCircle2,
  },
  Rejected: {
    label: "رد شده",
    className: "bg-destructive/10 text-destructive border-destructive/25",
    icon: XCircle,
  },
};

function StarRating({ rating }: { rating: number }) {
  const safe = Math.min(5, Math.max(0, Math.round(rating)));
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-0.5" aria-label={`امتیاز ${safe} از ۵`}>
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            className={cn(
              "h-3.5 w-3.5",
              star <= safe
                ? "fill-amber-400 text-amber-400"
                : "text-muted-foreground/30",
            )}
          />
        ))}
      </div>
      <span className="text-[10px] text-muted-foreground tabular-nums">
        {formatPersianNumber(safe)} از {formatPersianNumber(5)}
      </span>
    </div>
  );
}

function formatCreatedAt(iso: string): string {
  const dateLabel = formatPersianDate(iso);
  if (!dateLabel) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return dateLabel;
  const time = d.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
  return `${dateLabel} • ${time}`;
}

export default function Reviews() {
  const queryClient = useQueryClient();

  const [statusTab, setStatusTab] = useState<ReviewStatusFilter>("Pending");
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const [replyReview, setReplyReview] = useState<ProductReview | null>(null);
  const [replyText, setReplyText] = useState("");
  const [deletingReview, setDeletingReview] = useState<ProductReview | null>(null);

  const debouncedSearch = useDebouncedValue(searchTerm, 350);

  const queryParams = {
    status: statusTab,
    page,
    pageSize,
    search: debouncedSearch.trim() || undefined,
  };
  const currentQueryKey = reviewKeys.admin(queryParams);

  const {
    data,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useQuery({
    queryKey: currentQueryKey,
    queryFn: ({ signal }) => ReviewService.getAdminReviews(queryParams, { signal }),
    placeholderData: keepPreviousData,
  });

  const { data: sidebarPendingCount } = useQuery({
    queryKey: reviewKeys.pendingCount,
    queryFn: ReviewService.getPendingCount,
    staleTime: 60_000,
    retry: false,
  });

  const pendingCount =
    data?.pendingCount ??
    (statusTab === "Pending" && !debouncedSearch.trim() ? data?.totalCount : sidebarPendingCount) ??
    0;

  const tabCount = (key: ReviewStatusFilter): number | undefined => {
    if (key === "Pending") return pendingCount;
    if (key === "Approved") {
      return data?.approvedCount ?? (statusTab === "Approved" ? data?.totalCount : undefined);
    }
    if (key === "Rejected") {
      return data?.rejectedCount ?? (statusTab === "Rejected" ? data?.totalCount : undefined);
    }
    if (key === "All" && statusTab === "All") return data?.totalCount;
    return undefined;
  };

  const toggleExpand = (id: number | string) => {
    const key = String(id);
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const moderateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number | string; payload: ModerateReviewRequest }) =>
      ReviewService.moderateReview(id, payload),
    onMutate: async ({ id, payload }) => {
      await queryClient.cancelQueries({ queryKey: reviewKeys.all });

      const previousList = queryClient.getQueryData<AdminReviewsPagedResult>(currentQueryKey);
      const previousPending = queryClient.getQueryData<number>(reviewKeys.pendingCount);
      const target = previousList?.items.find((r) => String(r.id) === String(id));
      const wasPending = target?.status === "Pending";

      if (previousList) {
        const shouldRemove = statusTab !== "All" && statusTab !== payload.status;
        const nextItems = shouldRemove
          ? previousList.items.filter((r) => String(r.id) !== String(id))
          : previousList.items.map((r) =>
              String(r.id) === String(id)
                ? {
                    ...r,
                    status: payload.status,
                    adminReply: payload.adminReply?.trim() || r.adminReply,
                  }
                : r,
            );
        queryClient.setQueryData<AdminReviewsPagedResult>(currentQueryKey, {
          ...previousList,
          items: nextItems,
          totalCount: shouldRemove
            ? Math.max(0, previousList.totalCount - 1)
            : previousList.totalCount,
          pendingCount:
            typeof previousList.pendingCount === "number" && wasPending
              ? Math.max(0, previousList.pendingCount - 1)
              : previousList.pendingCount,
        });
      }

      if (wasPending && typeof previousPending === "number") {
        queryClient.setQueryData<number>(reviewKeys.pendingCount, Math.max(0, previousPending - 1));
      }

      return { previousList, previousPending };
    },
    onSuccess: (_result, { payload }) => {
      toast.success(
        payload.status === "Approved"
          ? payload.adminReply?.trim()
            ? "دیدگاه تایید و پاسخ مدیر ثبت شد"
            : "دیدگاه با موفقیت تایید شد"
          : "دیدگاه رد شد",
      );
      setReplyReview(null);
      setReplyText("");
    },
    onError: (err: unknown, _vars, ctx) => {
      if (ctx?.previousList) {
        queryClient.setQueryData(currentQueryKey, ctx.previousList);
      }
      if (typeof ctx?.previousPending === "number") {
        queryClient.setQueryData(reviewKeys.pendingCount, ctx.previousPending);
      }
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || "خطا در تغییر وضعیت دیدگاه");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: reviewKeys.all });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number | string) => ReviewService.deleteReview(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: reviewKeys.all });

      const previousList = queryClient.getQueryData<AdminReviewsPagedResult>(currentQueryKey);
      const previousPending = queryClient.getQueryData<number>(reviewKeys.pendingCount);
      const target = previousList?.items.find((r) => String(r.id) === String(id));
      const wasPending = target?.status === "Pending";

      if (previousList) {
        queryClient.setQueryData<AdminReviewsPagedResult>(currentQueryKey, {
          ...previousList,
          items: previousList.items.filter((r) => String(r.id) !== String(id)),
          totalCount: Math.max(0, previousList.totalCount - 1),
          pendingCount:
            typeof previousList.pendingCount === "number" && wasPending
              ? Math.max(0, previousList.pendingCount - 1)
              : previousList.pendingCount,
        });
      }

      if (wasPending && typeof previousPending === "number") {
        queryClient.setQueryData<number>(reviewKeys.pendingCount, Math.max(0, previousPending - 1));
      }

      return { previousList, previousPending };
    },
    onSuccess: () => {
      toast.success("دیدگاه با موفقیت حذف شد");
      setDeletingReview(null);
    },
    onError: (err: unknown, _id, ctx) => {
      if (ctx?.previousList) {
        queryClient.setQueryData(currentQueryKey, ctx.previousList);
      }
      if (typeof ctx?.previousPending === "number") {
        queryClient.setQueryData(reviewKeys.pendingCount, ctx.previousPending);
      }
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || "خطا در حذف دیدگاه");
      setDeletingReview(null);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: reviewKeys.all });
    },
  });

  const openReplyDialog = (review: ProductReview) => {
    setReplyReview(review);
    setReplyText(review.adminReply || "");
  };

  const reviews = data?.items ?? [];
  const totalCount = data?.totalCount ?? 0;
  const isMutating = moderateMutation.isPending || deleteMutation.isPending;

  return (
    <div className="space-y-6 py-2" dir="rtl">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-border/70 bg-gradient-to-l from-primary/10 via-card to-card p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                دیدگاه‌ها و امتیازات
              </h1>
              {pendingCount > 0 && (
                <Badge className="bg-warning/15 text-warning border border-warning/30 hover:bg-warning/20 tabular-nums">
                  {formatPersianNumber(pendingCount)} دیدگاه در انتظار بررسی
                </Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
              بررسی، تایید، رد و پاسخ رسمی فروشگاه به دیدگاه‌های مشتریان پیش از نمایش در صفحه محصول
            </p>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          className="gap-1.5 self-start sm:self-center"
          onClick={() => refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} />
          بروزرسانی
        </Button>
      </div>

      {/* Filters Toolbar */}
      <Card className="shadow-sm">
        <CardHeader className="pb-3 space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-muted p-1">
              {STATUS_TABS.map((tab) => {
                const count = tabCount(tab.key);
                const active = statusTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setStatusTab(tab.key);
                      setPage(1);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                      active
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span>{tab.label}</span>
                    {count !== undefined && (
                      <Badge
                        variant={tab.key === "Pending" && count > 0 ? "default" : "secondary"}
                        className={cn(
                          "h-5 min-w-5 px-1.5 text-[10px] tabular-nums",
                          tab.key === "Pending" &&
                            count > 0 &&
                            "bg-warning text-warning-foreground hover:bg-warning",
                        )}
                      >
                        {formatPersianNumber(count)}
                      </Badge>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-80">
              <Search className="absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="search"
                placeholder="جستجو در نام محصول، کاربر یا متن دیدگاه..."
                className="h-9 pr-8 text-xs"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {formatPersianNumber(totalCount)} دیدگاه
            </CardTitle>
            {isFetching && !isLoading && (
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="در حال بارگذاری" />
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {isError && !data ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed py-12 text-center">
              <AlertTriangle className="h-8 w-8 text-destructive" />
              <div>
                <p className="font-medium text-destructive">خطا در دریافت دیدگاه‌ها</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  لطفاً اتصال به سرور یا دسترسی حساب کاربری را بررسی کنید.
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => refetch()}>
                تلاش مجدد
              </Button>
            </div>
          ) : isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-16 w-full rounded-lg" />
              ))}
            </div>
          ) : reviews.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed py-14 text-center text-muted-foreground">
              <MessageSquare className="h-10 w-10 opacity-40" />
              <p className="text-sm font-medium text-foreground">
                دیدگاهی در این بخش یافت نشد
              </p>
              <p className="text-xs">
                {debouncedSearch.trim()
                  ? "عبارت جستجو را تغییر دهید یا فیلتر وضعیت را بررسی کنید."
                  : statusTab === "Pending"
                  ? "همه دیدگاه‌های جدید بررسی شده‌اند."
                  : "هنوز دیدگاهی با این وضعیت ثبت نشده است."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="text-right">محصول</TableHead>
                    <TableHead className="text-right">کاربر</TableHead>
                    <TableHead className="text-right">امتیاز</TableHead>
                    <TableHead className="text-right min-w-[260px]">دیدگاه</TableHead>
                    <TableHead className="text-right whitespace-nowrap">تاریخ ثبت</TableHead>
                    <TableHead className="text-right">وضعیت</TableHead>
                    <TableHead className="text-left">عملیات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {reviews.map((review) => {
                    const meta = STATUS_META[review.status];
                    const StatusIcon = meta.icon;
                    const expanded = expandedIds.has(String(review.id));
                    const isLong =
                      review.comment.length > EXPAND_CHAR_LIMIT ||
                      review.comment.includes("\n");
                    const displayComment =
                      isLong && !expanded
                        ? `${review.comment.slice(0, EXPAND_CHAR_LIMIT)}…`
                        : review.comment;

                    return (
                      <TableRow key={review.id} className="align-top">
                        <TableCell className="max-w-[190px]">
                          <Link
                            to={`/products?q=${encodeURIComponent(review.productName)}`}
                            className="font-medium text-sm text-primary hover:underline line-clamp-2"
                          >
                            {review.productName}
                          </Link>
                          {review.productId > 0 && (
                            <div className="mt-0.5 text-[10px] text-muted-foreground font-mono">
                              #{review.productId}
                            </div>
                          )}
                        </TableCell>

                        <TableCell className="whitespace-nowrap">
                          <div className="font-medium text-sm">{review.reviewerName}</div>
                          {review.isVerifiedPurchase && (
                            <Badge
                              variant="outline"
                              className="mt-1 gap-1 text-[10px] bg-success/10 text-success border-success/25"
                            >
                              <BadgeCheck className="h-3 w-3" />
                              خریدار تایید شده
                            </Badge>
                          )}
                        </TableCell>

                        <TableCell className="whitespace-nowrap">
                          <StarRating rating={review.rating} />
                        </TableCell>

                        <TableCell className="max-w-md space-y-1.5">
                          {review.title && (
                            <div className="font-semibold text-sm text-foreground">
                              {review.title}
                            </div>
                          )}
                          <p className="text-xs leading-6 text-muted-foreground whitespace-pre-line break-words">
                            {displayComment || "—"}
                          </p>
                          {isLong && (
                            <button
                              type="button"
                              onClick={() => toggleExpand(review.id)}
                              className="text-[11px] font-medium text-primary hover:underline"
                            >
                              {expanded ? "بستن متن" : "مشاهده کامل"}
                            </button>
                          )}
                          {review.adminReply && (
                            <div className="mt-2 rounded-lg border border-primary/20 bg-primary/5 p-2 text-xs">
                              <div className="mb-0.5 font-semibold text-primary">
                                پاسخ رسمی فروشگاه:
                              </div>
                              <p className="text-foreground/90 whitespace-pre-line">
                                {review.adminReply}
                              </p>
                            </div>
                          )}
                        </TableCell>

                        <TableCell className="whitespace-nowrap text-[11px] text-muted-foreground tabular-nums">
                          {formatCreatedAt(review.createdAt)}
                        </TableCell>

                        <TableCell className="whitespace-nowrap">
                          <Badge
                            variant="outline"
                            className={cn("gap-1 text-[11px]", meta.className)}
                          >
                            <StatusIcon className="h-3 w-3" />
                            {meta.label}
                          </Badge>
                        </TableCell>

                        <TableCell className="text-left">
                          <div className="flex items-center justify-end gap-1">
                            {review.status !== "Approved" && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1 px-2 text-xs bg-success/10 hover:bg-success/20 text-success border-success/30"
                                disabled={isMutating}
                                onClick={() =>
                                  moderateMutation.mutate({
                                    id: review.id,
                                    payload: { status: "Approved" },
                                  })
                                }
                                title="تایید دیدگاه"
                              >
                                <Check className="h-3.5 w-3.5" />
                                تایید
                              </Button>
                            )}
                            {review.status !== "Rejected" && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1 px-2 text-xs bg-destructive/10 hover:bg-destructive/20 text-destructive border-destructive/30"
                                disabled={isMutating}
                                onClick={() =>
                                  moderateMutation.mutate({
                                    id: review.id,
                                    payload: { status: "Rejected" },
                                  })
                                }
                                title="رد دیدگاه"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                رد
                              </Button>
                            )}
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-8 w-8 hover:border-primary/40 hover:text-primary"
                              disabled={isMutating}
                              onClick={() => openReplyDialog(review)}
                              title="پاسخ مدیر و تایید"
                              aria-label="پاسخ مدیر"
                            >
                              <MessageSquareReply className="h-4 w-4" />
                            </Button>
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-8 w-8 text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                              disabled={isMutating}
                              onClick={() => setDeletingReview(review)}
                              title="حذف دیدگاه"
                              aria-label="حذف دیدگاه"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {totalCount > 0 && (
            <DataTablePagination
              pageIndex={page}
              pageSize={pageSize}
              totalCount={totalCount}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
              isLoading={isFetching}
            />
          )}
        </CardContent>
      </Card>

      {/* Reply & Approve Dialog */}
      <Dialog
        open={Boolean(replyReview)}
        onOpenChange={(open) => {
          if (!open && !moderateMutation.isPending) {
            setReplyReview(null);
            setReplyText("");
          }
        }}
      >
        <DialogContent className="sm:max-w-lg" dir="rtl">
          <DialogHeader className="text-right">
            <DialogTitle className="flex items-center gap-2">
              <MessageSquareReply className="h-5 w-5 text-primary" />
              پاسخ مدیر و بررسی دیدگاه
            </DialogTitle>
            <DialogDescription>
              پاسخ رسمی فروشگاه زیر دیدگاه مشتری در صفحه محصول نمایش داده می‌شود.
            </DialogDescription>
          </DialogHeader>

          {replyReview && (
            <div className="space-y-4">
              <div className="rounded-lg border bg-muted/30 p-3 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground">
                      {replyReview.reviewerName}
                    </span>
                    {replyReview.isVerifiedPurchase && (
                      <Badge variant="outline" className="text-[10px] text-success border-success/25">
                        خریدار تایید شده
                      </Badge>
                    )}
                  </div>
                  <StarRating rating={replyReview.rating} />
                </div>
                <div className="text-[11px] text-muted-foreground">
                  محصول: <span className="text-foreground font-medium">{replyReview.productName}</span>
                </div>
                {replyReview.title && (
                  <div className="font-semibold text-foreground">{replyReview.title}</div>
                )}
                <p className="text-muted-foreground leading-6 whitespace-pre-line">
                  {replyReview.comment}
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="admin-reply-textarea">پاسخ رسمی فروشگاه (اختیاری)</Label>
                <Textarea
                  id="admin-reply-textarea"
                  rows={4}
                  placeholder="مثلاً: سپاس از خرید و بازخورد ارزشمند شما..."
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:justify-between">
            <Button
              type="button"
              variant="outline"
              disabled={moderateMutation.isPending}
              onClick={() => {
                setReplyReview(null);
                setReplyText("");
              }}
            >
              انصراف
            </Button>
            <div className="flex items-center gap-2">
              {replyReview && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    className="gap-1 bg-destructive/10 hover:bg-destructive/20 text-destructive border-destructive/30"
                    disabled={moderateMutation.isPending}
                    onClick={() =>
                      moderateMutation.mutate({
                        id: replyReview.id,
                        payload: {
                          status: "Rejected",
                          adminReply: replyText.trim() || undefined,
                        },
                      })
                    }
                  >
                    <XCircle className="h-4 w-4" />
                    رد دیدگاه
                  </Button>
                  <Button
                    type="button"
                    className="gap-1"
                    disabled={moderateMutation.isPending}
                    onClick={() =>
                      moderateMutation.mutate({
                        id: replyReview.id,
                        payload: {
                          status: "Approved",
                          adminReply: replyText.trim() || undefined,
                        },
                      })
                    }
                  >
                    {moderateMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    تایید و ثبت پاسخ
                  </Button>
                </>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={Boolean(deletingReview)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeletingReview(null);
        }}
      >
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-destructive/10">
                <AlertTriangle className="h-5 w-5 text-destructive" />
              </div>
              <div className="text-right">
                <AlertDialogTitle>حذف دیدگاه</AlertDialogTitle>
                <AlertDialogDescription>
                  این عملیات قابل بازگشت نیست.
                </AlertDialogDescription>
              </div>
            </div>
          </AlertDialogHeader>
          <div className="rounded-md border border-border bg-muted/30 p-3 text-sm text-foreground">
            آیا از حذف دیدگاه{" "}
            <span className="font-semibold">«{deletingReview?.reviewerName}»</span>{" "}
            برای محصول{" "}
            <span className="font-semibold">«{deletingReview?.productName}»</span>{" "}
            اطمینان دارید؟
          </div>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              انصراف
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (deletingReview) deleteMutation.mutate(deletingReview.id);
              }}
            >
              {deleteMutation.isPending ? "در حال حذف..." : "حذف دیدگاه"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
