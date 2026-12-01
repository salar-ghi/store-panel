import { AnalyticsOverview, HeatmapRow } from '@/types/analytics';
import { Product } from '@/types/product';
import { getProductPrice, getProductStock } from '@/data/ordersData';
import { formatPersianNumber } from '@/lib/format';

export type InsightSeverity = 'urgent' | 'opportunity' | 'warning' | 'positive';

export interface DashboardActionInsight {
  id: string;
  severity: InsightSeverity;
  badge: string;
  title: string;
  description: string;
  metricLabel?: string;
  ctaLabel: string;
  to: string;
}

export interface PeakOrderWindow {
  day: string;
  hourLabel: string;
  orders: number;
}

export interface DashboardExecutiveSummary {
  netProfitTotal: number;
  grossMarginPercent: number | null;
  topCategory: { name: string; sharePercent: number; value: number } | null;
  topProduct: { name: string; sales: number; quantity: number } | null;
  peakWindow: PeakOrderWindow | null;
  primaryTarget: { name: string; percent: number; remaining: number; unit: string } | null;
  lowStockCount: number;
  outOfStockCount: number;
  insights: DashboardActionInsight[];
}

export interface CatalogHealthSummary {
  totalShown: number;
  activeCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  healthyStockCount: number;
  estimatedValue: number;
}

const HEATMAP_HOUR_LABELS = ['۰۰:۰۰', '۰۳:۰۰', '۰۶:۰۰', '۰۹:۰۰', '۱۲:۰۰', '۱۵:۰۰', '۱۸:۰۰', '۲۱:۰۰'];

/**
 * Formats Toman amounts cleanly in compact Persian notation for executive KPI cards.
 */
export function formatCompactToman(amount: number): string {
  const n = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(n);
  const sign = n < 0 ? '−' : '';

  if (abs >= 1_000_000_000) {
    const val = (abs / 1_000_000_000).toLocaleString('fa-IR', { maximumFractionDigits: 1 });
    return `${sign}${val} میلیارد تومان`;
  }
  if (abs >= 1_000_000) {
    const val = (abs / 1_000_000).toLocaleString('fa-IR', { maximumFractionDigits: 1 });
    return `${sign}${val} میلیون تومان`;
  }
  if (abs >= 1_000) {
    const val = (abs / 1_000).toLocaleString('fa-IR', { maximumFractionDigits: 0 });
    return `${sign}${val} هزار تومان`;
  }
  return `${sign}${formatPersianNumber(Math.round(abs))} تومان`;
}

/**
 * Finds the highest-demand (day, hour) cell in the orders heatmap.
 */
export function findPeakOrderWindow(heatmap: HeatmapRow[]): PeakOrderWindow | null {
  if (!heatmap?.length) return null;

  let best: PeakOrderWindow | null = null;
  for (const row of heatmap) {
    if (!Array.isArray(row.hours)) continue;
    row.hours.forEach((count, colIndex) => {
      if (count > 0 && (!best || count > best.orders)) {
        best = {
          day: row.day,
          hourLabel: HEATMAP_HOUR_LABELS[colIndex] ?? `${colIndex * 3}:00`,
          orders: count,
        };
      }
    });
  }

  return best;
}

/**
 * Computes gross profit margin percentage for a product from its active price batch (if costPrice > 0).
 */
export function computeProductMarginPercent(product: Product): number | null {
  const batch = product.prices?.find((p) => p.amount > 0 && p.costPrice > 0);
  if (!batch) return null;
  const margin = ((batch.amount - batch.costPrice) / batch.amount) * 100;
  return Number.isFinite(margin) ? Math.round(margin) : null;
}

/**
 * Summarizes inventory & listing health across a list of products.
 */
export function computeCatalogHealth(products: Product[]): CatalogHealthSummary {
  let activeCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let healthyStockCount = 0;
  let estimatedValue = 0;

  for (const p of products) {
    if (p.status === 'active') activeCount += 1;
    const stock = getProductStock(p);
    const price = getProductPrice(p);
    const threshold = p.reorderLevel ?? p.stock?.reorderThreshold ?? 5;

    if (stock <= 0 || p.availability === 'out_of_stock') {
      outOfStockCount += 1;
    } else if (stock <= threshold) {
      lowStockCount += 1;
    } else {
      healthyStockCount += 1;
    }

    if (stock > 0 && price > 0) {
      estimatedValue += stock * price;
    }
  }

  return {
    totalShown: products.length,
    activeCount,
    lowStockCount,
    outOfStockCount,
    healthyStockCount,
    estimatedValue,
  };
}

/**
 * Derives concrete, revenue-oriented executive insights and operational alerts
 * from the analytics overview and recent catalog sample.
 */
export function computeDashboardInsights(
  overview?: AnalyticsOverview,
  catalogSample: Product[] = [],
): DashboardExecutiveSummary {
  const sales = overview?.sales ?? [];
  const profitMargins = overview?.profitMargin ?? [];
  const categories = overview?.categoryDistribution ?? [];
  const topProducts = overview?.topProducts ?? [];
  const targets = overview?.monthlyTargets ?? [];
  const returnRows = overview?.returnRate ?? [];
  const kpis = overview?.kpis;

  const netProfitTotal = sales.reduce((sum, pt) => sum + (pt.profit || 0), 0);
  const totalSalesSeries = sales.reduce((sum, pt) => sum + (pt.sales || 0), 0);

  let grossMarginPercent: number | null = null;
  if (profitMargins.length > 0) {
    const avg = profitMargins.reduce((sum, pt) => sum + (pt.margin || 0), 0) / profitMargins.length;
    grossMarginPercent = Number.isFinite(avg) ? Math.round(avg * 10) / 10 : null;
  } else if (totalSalesSeries > 0 && netProfitTotal > 0) {
    grossMarginPercent = Math.round((netProfitTotal / totalSalesSeries) * 1000) / 10;
  }

  const totalCatValue = categories.reduce((sum, c) => sum + (c.value || 0), 0);
  const sortedCategories = [...categories].sort((a, b) => b.value - a.value);
  const topCategory =
    sortedCategories[0] && totalCatValue > 0
      ? {
          name: sortedCategories[0].name,
          value: sortedCategories[0].value,
          sharePercent: Math.round((sortedCategories[0].value / totalCatValue) * 100),
        }
      : null;

  const sortedProducts = [...topProducts].sort((a, b) => b.sales - a.sales);
  const topProduct = sortedProducts[0]
    ? {
        name: sortedProducts[0].name,
        sales: sortedProducts[0].sales,
        quantity: sortedProducts[0].quantity,
      }
    : null;

  const peakWindow = findPeakOrderWindow(overview?.ordersHeatmap ?? []);

  const firstTarget = targets.find((t) => t.target > 0);
  const primaryTarget = firstTarget
    ? {
        name: firstTarget.name,
        percent: Math.min(100, Math.round((firstTarget.current / firstTarget.target) * 100)),
        remaining: Math.max(0, firstTarget.target - firstTarget.current),
        unit: firstTarget.unit,
      }
    : null;

  const health = computeCatalogHealth(catalogSample);
  const insights: DashboardActionInsight[] = [];

  // 1. Stockout / low-stock revenue leakage alert
  if (health.outOfStockCount > 0 || health.lowStockCount > 0) {
    const urgent = health.outOfStockCount > 0;
    insights.push({
      id: 'stock-protection',
      severity: urgent ? 'urgent' : 'warning',
      badge: urgent ? 'اولویت فوری' : 'هشدار موجودی',
      title: urgent
        ? `${formatPersianNumber(health.outOfStockCount)} محصول ناموجود در کاتالوگ`
        : `${formatPersianNumber(health.lowStockCount)} محصول نزدیک به اتمام موجودی`,
      description:
        health.outOfStockCount > 0 && health.lowStockCount > 0
          ? `علاوه بر کالاهای ناموجود، ${formatPersianNumber(health.lowStockCount)} کالا نیز به حد سفارش مجدد رسیده‌اند. تامین سریع مانع افت فروش می‌شود.`
          : 'برای جلوگیری از از دست رفتن ترافیک خریداران، موجودی این کالاها را پیش از پیک سفارش شارژ کنید.',
      metricLabel: `${formatPersianNumber(health.outOfStockCount + health.lowStockCount)} SKU`,
      ctaLabel: 'مدیریت موجودی کالاها',
      to: '/products?focus=low_stock',
    });
  }

  // 2. Peak ordering window -> Banner & Promotion timing
  if (peakWindow) {
    insights.push({
      id: 'golden-hour',
      severity: 'opportunity',
      badge: 'فرصت فروش',
      title: `ساعت طلایی سفارش: ${peakWindow.day} ساعت ${peakWindow.hourLabel}`,
      description:
        'بیشترین تراکم خرید مشتریان در این بازه ثبت شده است. زمان‌بندی بنرهای صفحه اول و کدهای تخفیف ساعتی پیش از این پیک، نرخ تبدیل را افزایش می‌دهد.',
      metricLabel: `${formatPersianNumber(peakWindow.orders)} سفارش`,
      ctaLabel: 'تنظیم بنر و کمپین',
      to: '/banners',
    });
  }

  // 3. Return rate leakage
  const worstReturn = [...returnRows].sort((a, b) => b.rate - a.rate)[0];
  if (worstReturn && worstReturn.rate >= 5) {
    insights.push({
      id: 'return-leakage',
      severity: 'warning',
      badge: 'کنترل مرجوعی',
      title: `مرجوعی بالا در دسته «${worstReturn.category}»`,
      description: `نرخ مرجوعی این دسته به ${worstReturn.rate.toLocaleString('fa-IR')}٪ رسیده است. بازبینی تصاویر واقعی، راهنمای سایز و مشخصات فنی می‌تواند سود خالص را بازیابی کند.`,
      metricLabel: `${formatPersianNumber(worstReturn.returns)} مرجوعی`,
      ctaLabel: 'بررسی مرجوعی‌ها',
      to: '/orders/returned',
    });
  } else if ((kpis?.returnRate ?? 0) >= 5) {
    insights.push({
      id: 'return-overall',
      severity: 'warning',
      badge: 'کنترل مرجوعی',
      title: `نرخ مرجوعی کل ${(kpis?.returnRate ?? 0).toLocaleString('fa-IR')}٪ است`,
      description: 'بررسی دلایل پرتکرار مرجوعی و تکمیل مشخصات محصولات پرفروش، هزینه ارسال برگشتی را کاهش می‌دهد.',
      metricLabel: `${(kpis?.returnRate ?? 0).toLocaleString('fa-IR')}٪`,
      ctaLabel: 'مشاهده مرجوعی‌ها',
      to: '/orders/returned',
    });
  }

  // 4. Hero product / category promotion lever
  if (topProduct) {
    insights.push({
      id: 'hero-product',
      severity: 'positive',
      badge: 'ستاره فروش',
      title: `تمرکز روی محصول پرفروش: ${topProduct.name}`,
      description:
        topCategory
          ? `دسته «${topCategory.name}» ${formatPersianNumber(topCategory.sharePercent)}٪ سهم فروش را در اختیار دارد. ایجاد بسته پیشنهادی (Bundle) با این محصول میانگین سبد خرید را بالا می‌برد.`
          : 'قرار دادن این محصول در جایگاه بنر ویژه و پیشنهاد محصولات مکمل، ارزش سبد خرید را افزایش می‌دهد.',
      metricLabel: formatCompactToman(topProduct.sales),
      ctaLabel: 'ساخت تخفیف و بسته',
      to: '/promotions',
    });
  } else if (primaryTarget) {
    insights.push({
      id: 'target-pace',
      severity: primaryTarget.percent >= 80 ? 'positive' : 'opportunity',
      badge: 'هدف ماهانه',
      title: `${formatPersianNumber(primaryTarget.percent)}٪ از هدف «${primaryTarget.name}» محقق شده`,
      description:
        primaryTarget.remaining > 0
          ? `تنها ${formatPersianNumber(primaryTarget.remaining)} ${primaryTarget.unit} تا تکمیل هدف باقی مانده است. تمرکز روی کمپین‌های دسته‌های پرفروش فاصله را می‌بندد.`
          : 'هدف دوره جاری با موفقیت پشت سر گذاشته شد. می‌توانید سقف هدف جدید تعریف کنید.',
      metricLabel: `${formatPersianNumber(primaryTarget.percent)}٪`,
      ctaLabel: 'تحلیل دقیق‌تر',
      to: '/analytics',
    });
  }

  // 5. Conversion / AOV fallback if insights list is sparse (e.g. brand-new store with zero analytics)
  if (insights.length < 3) {
    insights.push({
      id: 'catalog-growth',
      severity: 'opportunity',
      badge: 'رشد فروش',
      title: 'افزایش میانگین سبد خرید با محصولات مکمل و بنر هدفمند',
      description:
        'تکمیل تصاویر WebP باکیفیت، ویژگی‌های قابل فیلتر در دسته‌بندی‌ها و لینک مستقیم بنرها به دسته‌های پرفروش، نرخ تبدیل فروشگاه را به‌طور ملموس تقویت می‌کند.',
      ctaLabel: 'بهینه‌سازی محصولات',
      to: '/products',
    });
  }

  return {
    netProfitTotal,
    grossMarginPercent,
    topCategory,
    topProduct,
    peakWindow,
    primaryTarget,
    lowStockCount: health.lowStockCount,
    outOfStockCount: health.outOfStockCount,
    insights: insights.slice(0, 4),
  };
}
