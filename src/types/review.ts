export type ReviewStatus = 'Pending' | 'Approved' | 'Rejected';
export type ReviewStatusFilter = ReviewStatus | 'All';

export interface ProductReview {
  id: number | string;
  productId: number;
  productName: string;
  userId?: string;
  reviewerName: string;
  isVerifiedPurchase: boolean;
  rating: number;
  title?: string | null;
  comment: string;
  status: ReviewStatus;
  adminReply?: string | null;
  moderatedAt?: string | null;
  createdAt: string;
}

export interface AdminReviewsQuery {
  status?: ReviewStatusFilter;
  page?: number;
  pageSize?: number;
  search?: string;
}

export interface AdminReviewsPagedResult {
  items: ProductReview[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  pendingCount?: number;
  approvedCount?: number;
  rejectedCount?: number;
}

export interface ModerateReviewRequest {
  status: 'Approved' | 'Rejected';
  adminReply?: string;
}
