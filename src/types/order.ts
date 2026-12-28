import { OrderDiscount, PaymentSplit, PaymentStatus } from './payment';

export interface OrderItem {
  id: string;
  productId: number;
  productName: string;
  categoryId: number;
  categoryName: string;
  brandId: number;
  brandName: string;
  /** Quantity. Integer when saleUnit='piece', decimal when 'weight'. */
  quantity: number;
  /** How this line is priced: per piece or per weight unit. Defaults to 'piece'. */
  saleUnit?: 'piece' | 'weight';
  /** When saleUnit='weight', the weight unit being sold (e.g. 'kilogram'). */
  weightUnit?: 'gram' | 'kilogram';
  unitPrice: number;
  totalPrice: number;
  // Inventory location this item is picked from
  spaceId?: number;
  spaceName?: string;
  zoneId?: number;
  zoneName?: string;
  shelfId?: number;
  shelfCode?: string;
}

export type OrderChannel = 'online' | 'physical_pos' | 'phone' | 'marketplace' | 'panel';

export const OrderChannelLabels: Record<OrderChannel, string> = {
  online: 'فروشگاه آنلاین',
  physical_pos: 'فروش حضوری (POS)',
  phone: 'تلفنی',
  marketplace: 'مارکت‌پلیس',
  panel: 'پنل مدیریت',
};

export function validatePosShiftSelection(input: {
  channel?: OrderChannel;
  cashierShiftId?: string;
  isEditing: boolean;
  openShiftIds?: string[];
}): string | null {
  if (input.isEditing || input.channel !== 'physical_pos') return null;
  if (!input.cashierShiftId?.trim()) {
    return 'برای ثبت فروش حضوری (POS)، انتخاب یک شیفت فعال صندوق‌دار الزامی است';
  }
  if (input.openShiftIds && !input.openShiftIds.includes(input.cashierShiftId)) {
    return 'شیفت انتخاب‌شده دیگر باز نیست؛ لطفاً یک شیفت فعال انتخاب کنید';
  }
  return null;
}

export function computeOrderTotals(input: {
  subtotal: number;
  discountAmount: number;
  vatRate?: number;
  shippingAmount?: number;
}): {
  taxableBase: number;
  vatRate: number;
  vatAmount: number;
  shippingAmount: number;
  finalTotal: number;
} {
  const subtotal = Math.max(0, Number(input.subtotal) || 0);
  const discountAmount = Math.max(0, Math.min(subtotal, Number(input.discountAmount) || 0));
  const taxableBase = Math.max(0, subtotal - discountAmount);
  const vatRate = Math.max(0, Math.min(100, Number(input.vatRate) || 0));
  const vatAmount = vatRate > 0 ? Math.round((taxableBase * vatRate) / 100) : 0;
  const shippingAmount = Math.max(0, Math.round(Number(input.shippingAmount) || 0));
  const finalTotal = Math.max(0, taxableBase + vatAmount + shippingAmount);
  return { taxableBase, vatRate, vatAmount, shippingAmount, finalTotal };
}

export interface Order {
  id: string;
  /** Linked user id (when picked from existing users). */
  customerId?: string;
  customer: string;
  customerPhone?: string;
  customerAddress?: string;
  items?: OrderItem[];
  itemCount?: number;
  totalItems?: number;
  /** Items subtotal (sum of OrderItem.totalPrice). */
  total: number;
  /** Discount applied to the whole order. */
  discount?: OrderDiscount;
  /** Promo code validated by POST /api/Promotion/discounts/calculate. */
  discountCode?: string;
  discountAmount?: number;
  /** VAT percentage (0..100) applied on (total - discountAmount). */
  vatRate?: number;
  /** Computed VAT / tax amount. */
  vatAmount?: number;
  /** Shipping / delivery fee. */
  shippingAmount?: number;
  /** (total - discountAmount) + vatAmount + shippingAmount. */
  finalTotal?: number;
  payments?: PaymentSplit[];
  paymentStatus?: PaymentStatus;
  status: 'pending' | 'approved' | 'rejected' | 'shipped' | 'delivered';
  /** Where the order originated. */
  channel?: OrderChannel;
  branchId?: string;
  registerId?: string;
  cashierShiftId?: string;
  /** Optional basket the order was converted from (storefront carts). */
  basketId?: string;
  date: string;
  orderDate?: string;
  notes?: string;
}

export interface CreateOrderRequest {
  customerId?: string;
  customer: string;
  customerPhone?: string;
  customerAddress?: string;
  items: Omit<OrderItem, 'id'>[];
  discount?: OrderDiscount;
  discountCode?: string;
  discountAmount?: number;
  vatRate?: number;
  vatAmount?: number;
  shippingAmount?: number;
  total: number;
  finalTotal: number;
  payments: PaymentSplit[];
  paymentStatus: PaymentStatus;
  channel?: OrderChannel;
  branchId?: string;
  registerId?: string;
  cashierShiftId?: string;
  basketId?: string;
  notes?: string;
}

export type ReturnReason =
  | 'damaged'
  | 'wrong_item'
  | 'changed_mind'
  | 'expired'
  | 'quality'
  | 'other';

export const ReturnReasonLabels: Record<ReturnReason, string> = {
  damaged: 'کالای آسیب‌دیده',
  wrong_item: 'محصول اشتباه',
  changed_mind: 'انصراف مشتری',
  expired: 'تاریخ گذشته',
  quality: 'کیفیت نامناسب',
  other: 'سایر',
};

export interface ReturnItem {
  orderItemId: string;
  productId: number;
  productName: string;
  quantity: number;
  unitPrice: number;
  reason: ReturnReason;
  note?: string;
}

export interface CreateReturnRequest {
  orderId: string;
  items: ReturnItem[];
  refunds: PaymentSplit[];
  totalRefund: number;
  notes?: string;
}

/** Query for GET /api/Order/admin/orders with server-side paging and filters. */
export interface OrderPagedQuery {
  /** 1-based page number. */
  page?: number;
  pageSize?: number;
  search?: string;
  status?: Order['status'] | 'all';
  channel?: OrderChannel | 'all';
}

export interface OrderPagedResult {
  items: Order[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  totalPages: number;
  channelCounts?: Partial<Record<'all' | OrderChannel, number>>;
  /**
   * true  → backend returned a paged envelope ({ items, totalCount }).
   * false → backend returned a plain array; callers should filter/paginate client-side.
   */
  serverPaged: boolean;
}
