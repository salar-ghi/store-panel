import apiClient from '@/lib/api-client';
import {
  AdminReviewsPagedResult,
  AdminReviewsQuery,
  ModerateReviewRequest,
  ProductReview,
  ReviewStatus,
} from '@/types/review';

export const reviewKeys = {
  all: ['reviews'] as const,
  admin: (query: AdminReviewsQuery) => ['reviews', 'admin', query] as const,
  pendingCount: ['reviews', 'pending-count'] as const,
};

function unwrapEnvelope(raw: unknown): unknown {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if (
      'data' in obj &&
      obj.data !== undefined &&
      obj.data !== null &&
      ('success' in obj || 'statusCode' in obj || 'message' in obj || 'timestamp' in obj)
    ) {
      return obj.data;
    }
  }
  return raw;
}

function normalizeStatus(raw: unknown): ReviewStatus {
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (lower === 'approved' || lower === '1' || lower === 'accepted') return 'Approved';
    if (lower === 'rejected' || lower === '2' || lower === 'declined') return 'Rejected';
    return 'Pending';
  }
  if (typeof raw === 'number') {
    if (raw === 1) return 'Approved';
    if (raw === 2) return 'Rejected';
    return 'Pending';
  }
  return 'Pending';
}

function normalizeReview(input: Record<string, unknown>): ProductReview {
  const productObj = input.product as Record<string, unknown> | undefined;
  const userObj = input.user as Record<string, unknown> | undefined;

  const rawProductId = input.productId ?? input.ProductId ?? productObj?.id ?? 0;
  const rawRating = Number(input.rating ?? input.Rating ?? 0);
  const fullNameFromUser = userObj
    ? `${String(userObj.firstName ?? '')} ${String(userObj.lastName ?? '')}`.trim()
    : '';

  return {
    id: (input.id ?? input.Id ?? '') as number | string,
    productId: Number.isFinite(Number(rawProductId)) ? Number(rawProductId) : 0,
    productName:
      String(
        input.productName ??
          input.ProductName ??
          productObj?.name ??
          (rawProductId ? `محصول #${rawProductId}` : '—'),
      ),
    userId:
      typeof (input.userId ?? input.UserId) === 'string'
        ? String(input.userId ?? input.UserId)
        : undefined,
    reviewerName:
      String(
        input.reviewerName ??
          input.ReviewerName ??
          input.userName ??
          input.authorName ??
          fullNameFromUser ??
          '',
      ).trim() || 'کاربر فروشگاه',
    isVerifiedPurchase: Boolean(
      input.isVerifiedPurchase ?? input.IsVerifiedPurchase ?? input.verifiedPurchase,
    ),
    rating: Math.min(5, Math.max(0, Number.isFinite(rawRating) ? rawRating : 0)),
    title:
      typeof (input.title ?? input.Title) === 'string'
        ? String(input.title ?? input.Title)
        : null,
    comment: String(input.comment ?? input.Comment ?? input.body ?? input.text ?? ''),
    status: normalizeStatus(input.status ?? input.Status),
    adminReply:
      typeof (input.adminReply ?? input.AdminReply ?? input.reply) === 'string'
        ? String(input.adminReply ?? input.AdminReply ?? input.reply)
        : null,
    moderatedAt:
      typeof (input.moderatedAt ?? input.ModeratedAt) === 'string'
        ? String(input.moderatedAt ?? input.ModeratedAt)
        : null,
    createdAt: String(
      input.createdAt ??
        input.CreatedAt ??
        input.createdTime ??
        input.CreatedTime ??
        new Date().toISOString(),
    ),
  };
}

function normalizePagedResult(
  raw: unknown,
  fallbackPage: number,
  fallbackPageSize: number,
): AdminReviewsPagedResult {
  const payload = unwrapEnvelope(raw);
  if (Array.isArray(payload)) {
    const items = payload.map((item) => normalizeReview(item as Record<string, unknown>));
    return {
      items,
      totalCount: items.length,
      page: fallbackPage,
      pageSize: fallbackPageSize,
      totalPages: Math.max(1, Math.ceil(items.length / fallbackPageSize)),
    };
  }

  const obj = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  const rawList = obj.items ?? obj.data ?? obj.result ?? obj.value ?? obj.reviews ?? [];
  const items = Array.isArray(rawList)
    ? rawList.map((item) => normalizeReview(item as Record<string, unknown>))
    : [];

  const totalCountRaw = obj.totalCount ?? obj.TotalCount ?? obj.total ?? obj.count;
  const totalCount = typeof totalCountRaw === 'number' ? totalCountRaw : items.length;
  const pageRaw = obj.page ?? obj.Page ?? obj.pageIndex ?? obj.PageIndex;
  const page = typeof pageRaw === 'number' && pageRaw > 0 ? pageRaw : fallbackPage;
  const pageSizeRaw = obj.pageSize ?? obj.PageSize;
  const pageSize =
    typeof pageSizeRaw === 'number' && pageSizeRaw > 0 ? pageSizeRaw : fallbackPageSize;
  const totalPagesRaw = obj.totalPages ?? obj.TotalPages;
  const totalPages =
    typeof totalPagesRaw === 'number' && totalPagesRaw > 0
      ? totalPagesRaw
      : Math.max(1, Math.ceil(totalCount / pageSize));

  const readCount = (...keys: string[]): number | undefined => {
    for (const k of keys) {
      if (typeof obj[k] === 'number' && Number.isFinite(obj[k] as number)) {
        return obj[k] as number;
      }
    }
    return undefined;
  };

  return {
    items,
    totalCount,
    page,
    pageSize,
    totalPages,
    pendingCount: readCount('pendingCount', 'PendingCount'),
    approvedCount: readCount('approvedCount', 'ApprovedCount'),
    rejectedCount: readCount('rejectedCount', 'RejectedCount'),
  };
}

export const ReviewService = {
  async getAdminReviews(
    query: AdminReviewsQuery = {},
    options?: { signal?: AbortSignal; skipAuthLogout?: boolean },
  ): Promise<AdminReviewsPagedResult> {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));
    const params: Record<string, unknown> = { page, pageSize };
    if (query.status && query.status !== 'All') {
      params.status = query.status;
    }
    const search = query.search?.trim();
    if (search) params.search = search;

    const response = await apiClient.get<unknown>('/api/products/reviews/admin', {
      params,
      signal: options?.signal,
      _skipAuthLogout: options?.skipAuthLogout,
    });
    return normalizePagedResult(response.data, page, pageSize);
  },

  /** Lightweight badge query for the sidebar; fails silently if unavailable or unauthorized. */
  async getPendingCount(): Promise<number> {
    try {
      const result = await ReviewService.getAdminReviews(
        { status: 'Pending', page: 1, pageSize: 1 },
        { skipAuthLogout: true },
      );
      return result.pendingCount ?? result.totalCount ?? 0;
    } catch {
      return 0;
    }
  },

  async moderateReview(
    id: number | string,
    payload: ModerateReviewRequest,
  ): Promise<ProductReview | null> {
    const body: ModerateReviewRequest = {
      status: payload.status,
      ...(payload.adminReply?.trim() ? { adminReply: payload.adminReply.trim() } : {}),
    };
    const response = await apiClient.patch<unknown>(
      `/api/products/reviews/${encodeURIComponent(String(id))}/moderate`,
      body,
    );
    const unwrapped = unwrapEnvelope(response.data);
    if (unwrapped && typeof unwrapped === 'object' && !Array.isArray(unwrapped)) {
      return normalizeReview(unwrapped as Record<string, unknown>);
    }
    return null;
  },

  async deleteReview(id: number | string): Promise<void> {
    await apiClient.delete(`/api/products/reviews/${encodeURIComponent(String(id))}`);
  },
};

export default ReviewService;
