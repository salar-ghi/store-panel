import {
  BehaviorGoal,
  BehaviorGoalMetricKey,
  BehaviorSnapshotMetrics,
  GoalDirection,
  GoalTeamOwner,
  ProductMerchandisingRow,
  UserBehaviorSummary,
  WebVitalRating,
} from '@/types/behavior';
import { formatPersianNumber } from '@/lib/format';

export interface GoalMetricPreset {
  key: BehaviorGoalMetricKey;
  label: string;
  unit: string;
  direction: GoalDirection;
  defaultTarget: number;
  teamOwner: GoalTeamOwner;
  description: string;
}

export const BEHAVIOR_GOAL_PRESETS: GoalMetricPreset[] = [
  {
    key: 'funnel_conversion_pct',
    label: 'نرخ تبدیل کل قیف (خرید / نشست)',
    unit: '٪',
    direction: 'higher_better',
    defaultTarget: 2.5,
    teamOwner: 'product',
    description: 'نسبت session_start به purchase در کل فروشگاه',
  },
  {
    key: 'auth_gate_pass_pct',
    label: 'نرخ عبور از دروازه احراز هویت پرداخت',
    unit: '٪',
    direction: 'higher_better',
    defaultTarget: 75,
    teamOwner: 'product',
    description: 'نسبت تکمیل checkout_step:0 (auth_gate) به مرحله آدرس و پرداخت',
  },
  {
    key: 'pdp_to_cart_pct',
    label: 'نرخ افزودن به سبد از صفحه محصول',
    unit: '٪',
    direction: 'higher_better',
    defaultTarget: 12,
    teamOwner: 'seller',
    description: 'نسبت add_to_cart به product_view برای کالاهای موجود',
  },
  {
    key: 'zero_result_search_pct',
    label: 'سهم جستجوهای بدون نتیجه',
    unit: '٪',
    direction: 'lower_better',
    defaultTarget: 5,
    teamOwner: 'seller',
    description: 'درصد search_performed با isZeroResult=true (هرچه کمتر بهتر)',
  },
  {
    key: 'mobile_p75_lcp_ms',
    label: 'سرعت بارگذاری موبایل (p75 LCP)',
    unit: 'ms',
    direction: 'lower_better',
    defaultTarget: 2500,
    teamOwner: 'product',
    description: 'صدک ۷۵ زمان نمایش محتوای اصلی در شبکه موبایل ایران',
  },
  {
    key: 'promo_success_pct',
    label: 'نرخ موفقیت کدهای تخفیف',
    unit: '٪',
    direction: 'higher_better',
    defaultTarget: 80,
    teamOwner: 'marketing',
    description: 'نسبت موفقیت promo_code_attempt در مرحله تسویه',
  },
  {
    key: 'banner_ctr_pct',
    label: 'نرخ کلیک بنرهای صفحه اصلی (CTR)',
    unit: '٪',
    direction: 'higher_better',
    defaultTarget: 3.5,
    teamOwner: 'marketing',
    description: 'نسبت banner_click به banner_impression',
  },
  {
    key: 'user_conversion_pct',
    label: 'نرخ تبدیل کاربر هدف',
    unit: '٪',
    direction: 'higher_better',
    defaultTarget: 15,
    teamOwner: 'marketing',
    description: 'نسبت خرید به نشست‌های ثبت‌شده برای کاربر',
  },
];

export const DEFAULT_BEHAVIOR_GOALS: BehaviorGoal[] = [
  {
    id: 'goal-funnel-conversion',
    title: 'ارتقای نرخ تبدیل نهایی فروشگاه',
    metricKey: 'funnel_conversion_pct',
    targetValue: 2.5,
    unit: '٪',
    direction: 'higher_better',
    range: '7d',
    teamOwner: 'product',
    notes: 'کاهش ریزش از سبد تا خرید نهایی',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'goal-auth-gate',
    title: 'عبور روان از مرحله احراز هویت پرداخت',
    metricKey: 'auth_gate_pass_pct',
    targetValue: 75,
    unit: '٪',
    direction: 'higher_better',
    range: '7d',
    teamOwner: 'product',
    notes: 'بهبود جریان OTP و خطای فیلد موبایل/کدپستی',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'goal-zero-search',
    title: 'کاهش جستجوهای بدون نتیجه (گپ کاتالوگ)',
    metricKey: 'zero_result_search_pct',
    targetValue: 5,
    unit: '٪',
    direction: 'lower_better',
    range: '7d',
    teamOwner: 'seller',
    notes: 'تامین کالاهای پرتقاضا و اصلاح مترادف و EAV',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'goal-mobile-lcp',
    title: 'تضمین سرعت موبایل زیر ۲.۵ ثانیه',
    metricKey: 'mobile_p75_lcp_ms',
    targetValue: 2500,
    unit: 'ms',
    direction: 'lower_better',
    range: '7d',
    teamOwner: 'product',
    notes: 'پایش Web Vitals روی اینترنت موبایل ایران',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

export interface GoalEvaluation {
  actualValue: number | null;
  progressPct: number;
  status: 'achieved' | 'on_track' | 'at_risk' | 'no_data';
}

/**
 * Evaluates a behavioral goal against current period actuals.
 */
export function evaluateBehaviorGoal(
  goal: BehaviorGoal,
  metrics: BehaviorSnapshotMetrics,
): GoalEvaluation {
  const actual = metrics[goal.metricKey];
  if (actual === undefined || actual === null || !Number.isFinite(actual)) {
    return { actualValue: null, progressPct: 0, status: 'no_data' };
  }

  if (goal.targetValue <= 0) {
    return { actualValue: actual, progressPct: 100, status: 'achieved' };
  }

  if (goal.direction === 'higher_better') {
    const progressPct = Math.min(100, Math.max(0, Math.round((actual / goal.targetValue) * 100)));
    const status =
      actual >= goal.targetValue
        ? 'achieved'
        : progressPct >= 75
        ? 'on_track'
        : 'at_risk';
    return { actualValue: actual, progressPct, status };
  }

  // Lower is better (e.g., LCP <= 2500ms or zero-result search <= 5%)
  if (actual <= goal.targetValue) {
    return { actualValue: actual, progressPct: 100, status: 'achieved' };
  }
  const progressPct = Math.min(
    99,
    Math.max(5, Math.round((goal.targetValue / Math.max(actual, 0.0001)) * 100)),
  );
  const status = actual <= goal.targetValue * 1.25 ? 'on_track' : 'at_risk';
  return { actualValue: actual, progressPct, status };
}

/**
 * Google Core Web Vitals p75 threshold classification.
 */
export function rateLcp(ms: number): WebVitalRating {
  if (ms <= 2500) return 'good';
  if (ms <= 4000) return 'needs_improvement';
  return 'poor';
}

export function rateTtfb(ms: number): WebVitalRating {
  if (ms <= 800) return 'good';
  if (ms <= 1800) return 'needs_improvement';
  return 'poor';
}

export function rateCls(cls: number): WebVitalRating {
  if (cls <= 0.1) return 'good';
  if (cls <= 0.25) return 'needs_improvement';
  return 'poor';
}

export type MerchandisingDiagnosis = 'restock_priority' | 'low_ctr' | 'weak_pdp' | 'healthy';

/**
 * Classifies a product's merchandising bottleneck for Seller, Product, and Marketing specialists.
 */
export function diagnoseMerchandisingRow(row: ProductMerchandisingRow): MerchandisingDiagnosis {
  if (!row.inStock || row.oosVariantSelects > 0) {
    if (row.views >= 10 || row.oosVariantSelects > 0) {
      return 'restock_priority';
    }
  }
  if (row.impressions >= 50 && row.ctrPct < 2) {
    return 'low_ctr';
  }
  if (row.inStock && row.views >= 20 && row.addToCartRatePct < 5) {
    return 'weak_pdp';
  }
  return 'healthy';
}

export type UserAbandonmentRisk = 'high' | 'medium' | 'low';

/**
 * Computes a behavioral readiness / churn-risk indicator for an individual shopper.
 */
export function classifyUserBehaviorRisk(summary: UserBehaviorSummary): {
  risk: UserAbandonmentRisk;
  label: string;
} {
  if (
    summary.checkoutFrictionCount >= 2 ||
    (summary.addToCartCount >= 2 && summary.purchaseCount === 0) ||
    summary.zeroResultSearches >= 3
  ) {
    return { risk: 'high', label: 'اصطکاک یا رهاسازی بالا' };
  }
  if (summary.addToCartCount >= 1 && summary.purchaseCount === 0) {
    return { risk: 'medium', label: 'نیازمند پیگیری خرید' };
  }
  return { risk: 'low', label: 'تجربه روان' };
}

export const EVENT_TYPE_LABELS: Record<string, string> = {
  session_start: 'شروع نشست',
  page_view: 'مشاهده صفحه',
  page_leave: 'خروج و ماندگاری صفحه',
  banner_impression: 'نمایش بنر',
  banner_click: 'کلیک بنر',
  search_performed: 'جستجو در فروشگاه',
  search: 'جستجو در فروشگاه',
  filter_applied: 'اعمال فیلتر / مرتب‌سازی',
  product_impression: 'نمایش کارت محصول',
  product_click: 'کلیک روی محصول',
  product_quick_view: 'نمای سریع محصول',
  product_view: 'مشاهده صفحه محصول',
  product_variant_select: 'انتخاب تنوع محصول',
  product_tab_view: 'مشاهده تب محصول',
  product_engagement: 'تعامل و اسکرول صفحه محصول',
  wishlist_toggle: 'علاقه‌مندی‌ها',
  compare_toggle: 'مقایسه محصول',
  product_share: 'اشتراک‌گذاری محصول',
  add_to_cart: 'افزودن به سبد خرید',
  update_cart_qty: 'تغییر تعداد در سبد',
  remove_from_cart: 'حذف از سبد خرید',
  cart_view: 'مشاهده سبد خرید',
  checkout_step: 'مرحله تسویه حساب',
  checkout_friction: 'اصطکاک / خطای تسویه',
  promo_code_attempt: 'تلاش کد تخفیف',
  purchase: 'تکمیل خرید',
  web_vitals: 'سنجش سرعت صفحه',
  web_vital: 'سنجش سرعت صفحه',
  user_identify: 'اتصال هویت کاربر',
};

export const ROUTE_GROUP_LABELS: Record<string, string> = {
  home: 'صفحه اصلی (home)',
  product: 'صفحه محصول (product)',
  category: 'دسته‌بندی (category)',
  basket: 'سبد خرید (basket)',
  checkout: 'تسویه حساب (checkout)',
  order_complete: 'تکمیل سفارش (order_complete)',
  compare: 'مقایسه (compare)',
  wishlist: 'علاقه‌مندی‌ها (wishlist)',
  auth: 'ورود و ثبت‌نام (auth)',
  account: 'حساب کاربری (account)',
  other: 'سایر صفحات (other)',
};

export const PRICING_STRATEGY_LABELS: Record<string, string> = {
  fifo: 'FIFO (قدیمی‌ترین سری)',
  latest: 'Latest (آخرین قیمت)',
  lowest: 'Lowest (ارزان‌ترین سری)',
  average: 'Average (میانگین)',
};

export const TEAM_OWNER_LABELS: Record<GoalTeamOwner, string> = {
  marketing: 'تیم بازاریابی',
  seller: 'تیم فروش و تامین',
  product: 'تیم محصول و فنی',
};

export function formatMsPersian(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  if (ms >= 1000) {
    return `${(ms / 1000).toLocaleString('fa-IR', { maximumFractionDigits: 2 })} ثانیه`;
  }
  return `${formatPersianNumber(Math.round(ms))} میلی‌ثانیه`;
}
