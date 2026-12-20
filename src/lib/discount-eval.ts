import { Discount, DiscountScope, normalizeDiscountScope } from "@/types/promotion";
import { OrderItem } from "@/types/order";
import { toPersianDigits } from "@/lib/persian-date";

export interface DiscountEvalContext {
  items: OrderItem[];
  subtotal: number;
  customerId?: string;
  customerRoleIds?: string[];
  branchId?: string;
  channel?: "online" | "pos";
}

export interface DiscountEvalResult {
  eligible: boolean;
  reason?: string;
  /** Preview estimate in toman deducted from the order subtotal (server is source of truth). */
  amount: number;
  /** Which line items the discount applied to (for preview hints). */
  matchedItemIds: string[];
}

export interface DiscountLookupMaps {
  categories?: Map<number, string>;
  brands?: Map<number, string>;
  products?: Map<number, string>;
  users?: Map<string, string>;
  roles?: Map<string, string>;
  branches?: Map<string, string>;
}

/** Returns whether a discount is currently in its active window. */
export function isDiscountActive(d: Discount, now = new Date()): boolean {
  if (!d.isActive) return false;
  if (new Date(d.startDate) > now) return false;
  if (new Date(d.endDate) < now) return false;
  if (d.maxUsage && d.usedCount >= d.maxUsage) return false;
  return true;
}

function computeAmount(d: Discount, applicable: number): number {
  let raw = 0;
  if (d.discountType === "percentage") {
    raw = Math.round((applicable * Math.min(100, Math.max(0, d.amount))) / 100);
  } else {
    raw = Math.min(applicable, Math.round(d.amount));
  }
  if (d.maxDiscountAmount && d.maxDiscountAmount > 0) {
    return Math.min(raw, Math.round(d.maxDiscountAmount));
  }
  return raw;
}

function scopeMatchesItems(scope: DiscountScope, items: OrderItem[]): OrderItem[] {
  switch (scope.type) {
    case "categories":
      return items.filter((i) => scope.categoryIds?.includes(i.categoryId));
    case "brands":
      return items.filter((i) => scope.brandIds?.includes(i.brandId));
    case "products":
      return items.filter((i) => scope.productIds?.includes(i.productId));
    default:
      return items;
  }
}

/**
 * Client-side preview evaluator for instant UI hints only.
 * Always use POST /api/Promotion/discounts/calculate as the single source of truth.
 */
export function evaluateDiscount(
  d: Discount,
  ctx: DiscountEvalContext,
): DiscountEvalResult {
  if (!isDiscountActive(d)) {
    return { eligible: false, reason: "کد تخفیف فعال نیست یا منقضی شده", amount: 0, matchedItemIds: [] };
  }
  if (d.allowedChannel && d.allowedChannel !== "all" && ctx.channel && d.allowedChannel !== ctx.channel) {
    return {
      eligible: false,
      reason: d.allowedChannel === "online" ? "این کد فقط برای خرید آنلاین معتبر است" : "این کد فقط برای فروش حضوری (POS) معتبر است",
      amount: 0,
      matchedItemIds: [],
    };
  }
  if (d.branchIds && d.branchIds.length > 0 && ctx.branchId && !d.branchIds.includes(ctx.branchId)) {
    return {
      eligible: false,
      reason: "این کد برای شعبه انتخاب‌شده مجاز نیست",
      amount: 0,
      matchedItemIds: [],
    };
  }
  if (d.minimumOrder && ctx.subtotal < d.minimumOrder) {
    return {
      eligible: false,
      reason: `حداقل مبلغ سفارش برای این کد ${d.minimumOrder.toLocaleString("fa-IR")} تومان است`,
      amount: 0,
      matchedItemIds: [],
    };
  }

  const scope = normalizeDiscountScope(d);

  // Customer / role scoped
  if (scope.type === "users") {
    if (!ctx.customerId || !scope.userIds?.includes(ctx.customerId)) {
      return { eligible: false, reason: "این کد برای این مشتری معتبر نیست", amount: 0, matchedItemIds: [] };
    }
    const amount = computeAmount(d, ctx.subtotal);
    return { eligible: amount > 0, amount, matchedItemIds: ctx.items.map((i) => i.id) };
  }
  if (scope.type === "roles") {
    const has = scope.roleIds?.some((r) => ctx.customerRoleIds?.includes(r));
    if (!has) {
      return { eligible: false, reason: "این کد برای گروه کاربری این مشتری معتبر نیست", amount: 0, matchedItemIds: [] };
    }
    const amount = computeAmount(d, ctx.subtotal);
    return { eligible: amount > 0, amount, matchedItemIds: ctx.items.map((i) => i.id) };
  }

  // Product / category / brand scoped (or all)
  const matched = scopeMatchesItems(scope, ctx.items);
  if (scope.type !== "all" && matched.length === 0) {
    return {
      eligible: false,
      reason: "هیچ‌کدام از اقلام سفارش با محدوده این کد تخفیف مطابقت ندارند",
      amount: 0,
      matchedItemIds: [],
    };
  }
  const applicable =
    scope.type === "all"
      ? ctx.subtotal
      : matched.reduce((s, i) => s + i.totalPrice, 0);
  const amount = computeAmount(d, applicable);
  return {
    eligible: amount > 0,
    amount,
    matchedItemIds: (scope.type === "all" ? ctx.items : matched).map((i) => i.id),
  };
}

export function formatDiscountScopeBadge(
  d: Discount,
  maps: DiscountLookupMaps = {},
): string {
  const scope = normalizeDiscountScope(d);
  const formatEntity = (
    prefix: string,
    unit: string,
    ids: (string | number)[] | undefined,
    lookup?: (id: string | number) => string | undefined,
  ): string => {
    const list = ids ?? [];
    if (list.length === 0) return prefix;
    const countLabel = `${toPersianDigits(list.length)} ${unit}`;
    const firstName = lookup?.(list[0]);
    if (list.length === 1) {
      return firstName ? `${prefix} ${firstName} (${countLabel})` : `${prefix} (${countLabel})`;
    }
    return firstName
      ? `${prefix} ${firstName} (${countLabel})`
      : `${prefix} (${countLabel})`;
  };

  switch (scope.type) {
    case "brands":
      return formatEntity("برند", "برند", scope.brandIds, (id) => maps.brands?.get(Number(id)));
    case "categories":
      return formatEntity("دسته‌بندی", "دسته", scope.categoryIds, (id) => maps.categories?.get(Number(id)));
    case "products":
      return formatEntity("محصول", "محصول", scope.productIds, (id) => maps.products?.get(Number(id)));
    case "users":
      return formatEntity("کاربران ویژه", "کاربر", scope.userIds, (id) => maps.users?.get(String(id)));
    case "roles":
      return formatEntity("گروه کاربری", "گروه", scope.roleIds, (id) => maps.roles?.get(String(id)));
    default:
      return "همه سفارش‌ها";
  }
}

export function formatDiscountBranchBadge(
  branchIds: string[] | undefined,
  branchMap?: Map<string, string>,
): string | null {
  if (!branchIds || branchIds.length === 0) return null;
  if (branchIds.length === 1) {
    return branchMap?.get(branchIds[0]) ?? `شعبه ${branchIds[0]}`;
  }
  const first = branchMap?.get(branchIds[0]);
  return first
    ? `${first} (+${toPersianDigits(branchIds.length - 1)} شعبه)`
    : `${toPersianDigits(branchIds.length)} شعبه`;
}

export const DiscountScopeLabels: Record<DiscountScope["type"], string> = {
  all: "همه سفارش‌ها (بدون محدودیت)",
  categories: "دسته‌بندی‌های خاص",
  brands: "برندهای خاص",
  products: "محصولات خاص",
  users: "کاربران خاص",
  roles: "گروه‌های کاربری",
};
