export type DiscountType = "percentage" | "fixed";
export type DiscountStatus = "active" | "expired" | "used" | "inactive";
export type DiscountAllowedChannel = "all" | "online" | "pos";

/**
 * Where the discount can be applied.
 * - `all`: any order, any product, any customer.
 * - `categories` | `brands` | `products`: at least one line item must match.
 * - `users`: only listed customers can use.
 * - `roles`: only customers with one of the listed roles (e.g. VIP) can use.
 */
export type DiscountScopeType =
  | "all"
  | "categories"
  | "brands"
  | "products"
  | "users"
  | "roles";

export interface DiscountScope {
  type: DiscountScopeType;
  categoryIds?: number[];
  brandIds?: number[];
  productIds?: number[];
  userIds?: string[];
  roleIds?: string[];
}

export interface Discount {
  id: string;
  code: string;
  discountType: DiscountType;
  amount: number;
  startDate: string;
  endDate: string;
  minimumOrder?: number;
  maxDiscountAmount?: number;
  maxUsage?: number;
  perUserMaxUsage?: number;
  usedCount: number;
  allowedChannel?: DiscountAllowedChannel;
  branchIds?: string[];
  description?: string;
  isActive: boolean;
  status: DiscountStatus;
  scope?: DiscountScope;
  // Optional flat scope fields returned by some backend endpoints
  scopeType?: DiscountScopeType;
  categoryIds?: number[];
  brandIds?: number[];
  productIds?: number[];
  userIds?: string[];
  roleIds?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateDiscountRequest {
  code: string;
  discountType: DiscountType;
  amount: number;
  startDate: string;
  endDate: string;
  minimumOrder?: number;
  maxDiscountAmount?: number;
  maxUsage?: number;
  perUserMaxUsage?: number;
  allowedChannel?: DiscountAllowedChannel;
  branchIds?: string[];
  description?: string;
  isActive: boolean;
  scope?: DiscountScope;
  // Flat mirror optional for backends expecting top-level rule fields
  scopeType?: DiscountScopeType;
}

export interface CalculateDiscountItemInput {
  itemId?: string;
  productId: number;
  categoryId?: number;
  brandId?: number;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface CalculateDiscountRequest {
  code: string;
  customerId?: string;
  customerRoleIds?: string[];
  branchId?: string;
  channel: "online" | "pos";
  subtotal: number;
  items: CalculateDiscountItemInput[];
}

export interface CalculateDiscountResponse {
  valid?: boolean;
  eligible?: boolean;
  code?: string;
  discountId?: string;
  discountType?: DiscountType;
  discountValue?: number;
  discountAmount: number;
  maxDiscountAmount?: number;
  qualifiedItemIds?: string[];
  qualifiedProductIds?: number[];
  matchedItemIds?: string[];
  payableTotal?: number;
  message?: string;
  reason?: string;
}

export const DiscountAllowedChannelLabels: Record<DiscountAllowedChannel, string> = {
  all: "همه کانال‌ها",
  online: "فروشگاه آنلاین",
  pos: "فروش حضوری (POS)",
};

export function normalizeDiscountScope(d: Partial<Discount>): DiscountScope {
  if (d.scope && d.scope.type) {
    return {
      type: d.scope.type,
      categoryIds: d.scope.categoryIds ?? d.categoryIds,
      brandIds: d.scope.brandIds ?? d.brandIds,
      productIds: d.scope.productIds ?? d.productIds,
      userIds: d.scope.userIds ?? d.userIds,
      roleIds: d.scope.roleIds ?? d.roleIds,
    };
  }
  const type: DiscountScopeType = d.scopeType ?? "all";
  return {
    type,
    categoryIds: d.categoryIds,
    brandIds: d.brandIds,
    productIds: d.productIds,
    userIds: d.userIds,
    roleIds: d.roleIds,
  };
}
