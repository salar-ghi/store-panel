import type { AttributeDataType, ProductAttributeValue } from '@/types/attribute';
import type {
  DimensionUnit,
  ProductContentBlock,
  ProductDimension,
  ProductVariant,
  ProductVariantOption,
  WeightUnit,
} from '@/types/product';
import type {
  CrawledBrandInfo,
  CrawledBreadcrumbNode,
  CrawledImageItem,
  CrawledProductPayload,
  CrawledSpecAttribute,
  CrawledVariantOffer,
  ExternalPlatform,
  ImportFetchTransport,
  ParsedSourceUrl,
} from '@/types/product-import';

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Converts Persian and Arabic-Indic numerals into ASCII 0-9. */
export function toEnglishDigits(input: string): string {
  if (!input) return '';
  let out = '';
  for (const ch of input) {
    const pIdx = PERSIAN_DIGITS.indexOf(ch);
    if (pIdx !== -1) {
      out += String(pIdx);
      continue;
    }
    const aIdx = ARABIC_DIGITS.indexOf(ch);
    if (aIdx !== -1) {
      out += String(aIdx);
      continue;
    }
    out += ch;
  }
  return out;
}

/** Standardizes Arabic-script variants (ي/ك/ة) into canonical Persian characters while keeping ZWNJ. */
export function normalizePersianText(input?: string | null): string {
  if (!input) return '';
  return input
    .replace(/\u064A|\u0649/g, 'ی') // ي / ى -> ی
    .replace(/\u0643/g, 'ک') // ك -> ک
    .replace(/\u0629|\u06C0/g, 'ه') // ة / ۀ -> ه
    .replace(/\u200c{2,}/g, '\u200c')
    .replace(/[ \t\r\n]+/g, ' ')
    .trim();
}

/**
 * Produces a ZWNJ-insensitive, case-insensitive, punctuation-free lookup key
 * so "صفحه نمایش" === "صفحه‌نمایش" and "گوشی موبایل" === "گوشی‌موبایل".
 */
export function normalizeComparisonKey(input?: string | null): string {
  if (!input) return '';
  return toEnglishDigits(normalizePersianText(input))
    .toLowerCase()
    .replace(/\u200c|\u200d|\u200e|\u200f/g, '')
    .replace(/[()[\]{}_\-–—/\\|،,;:.!؟?'"«»]+/g, ' ')
    .replace(/\s+/g, '')
    .trim();
}

/** Strips HTML tags and decodes common HTML entities cleanly into readable plain text. */
export function stripHtmlToText(html?: string | null): string {
  if (!html) return '';
  return normalizePersianText(
    html
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/\s*(p|div|li|h[1-6]|tr)\s*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&zwnj;/gi, '\u200c')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n'),
  );
}

/** Checks that a hostname is a public external internet host (blocks localhost / private RFC1918 SSRF targets). */
export function isSafeExternalHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) {
    return false;
  }
  if (h === '[::1]' || h === '::1' || h === '0.0.0.0') {
    return false;
  }
  const ipv4Match = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return false;
    }
  }
  return h.includes('.');
}

const PLATFORM_LABELS: Record<ExternalPlatform, string> = {
  digikala: 'دیجی‌کالا (Digikala)',
  torob: 'ترب (Torob)',
  basalam: 'باسلام (Basalam)',
  tecnolife: 'تکنولایف (Tecnolife)',
  generic: 'وب‌سایت فروشگاهی (Schema / OpenGraph)',
};

/**
 * Parses and validates an external e-commerce product URL, extracting platform,
 * product ID (e.g. dkp-20481188), and variant ID (e.g. ?variant_id=73610868).
 */
export function parseExternalProductUrl(rawInput: string): ParsedSourceUrl {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('لطفاً لینک صفحه محصول را وارد کنید.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('ساختار لینک واردشده معتبر نیست. لینک باید با https:// یا http:// شروع شود.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('فقط لینک‌های با پروتکل امن HTTP/HTTPS مجاز هستند.');
  }

  if (!isSafeExternalHostname(parsed.hostname)) {
    throw new Error('آدرس دامنه واردشده مجاز نیست.');
  }

  const host = parsed.hostname.toLowerCase();
  let platform: ExternalPlatform = 'generic';
  let externalProductId: string | undefined;
  let externalVariantId: string | undefined;

  if (host === 'digikala.com' || host.endsWith('.digikala.com')) {
    platform = 'digikala';
    const dkpMatch =
      parsed.pathname.match(/\/dkp-(\d+)/i) ||
      parsed.pathname.match(/\/v[12]\/product\/(\d+)/i) ||
      parsed.pathname.match(/\/product\/(\d+)/i);
    const queryProductId = parsed.searchParams.get('product_id')?.match(/^(\d+)$/)?.[1];
    externalProductId = dkpMatch?.[1] || queryProductId;

    const queryVariantId =
      parsed.searchParams.get('variant_id')?.match(/^(\d+)$/)?.[1] ||
      parsed.hash.match(/variant[_-]?id=(\d+)/i)?.[1];
    if (queryVariantId) {
      externalVariantId = queryVariantId;
    }

    if (!externalProductId) {
      throw new Error(
        'شناسه محصول دیجی‌کالا (مانند dkp-20481188) در لینک پیدا نشد. لطفاً لینک صفحه خود محصول را وارد کنید.',
      );
    }
  } else if (host === 'torob.com' || host.endsWith('.torob.com')) {
    platform = 'torob';
    externalProductId = parsed.pathname.match(/\/p\/([a-f0-9-]{8,})/i)?.[1];
  } else if (host === 'basalam.com' || host.endsWith('.basalam.com')) {
    platform = 'basalam';
    externalProductId = parsed.pathname.match(/\/product\/(\d+)/i)?.[1];
  } else if (
    host === 'tecnolife.ir' ||
    host.endsWith('.tecnolife.ir') ||
    host === 'tecnolife.com' ||
    host.endsWith('.tecnolife.com')
  ) {
    platform = 'tecnolife';
    externalProductId = parsed.pathname.match(/product-(\d+)/i)?.[1];
  }

  return {
    rawUrl: trimmed,
    normalizedUrl: parsed.toString(),
    platform,
    platformLabel: PLATFORM_LABELS[platform],
    externalProductId,
    externalVariantId,
  };
}

/** Converts Iranian Rials (IRR) to Tomans (IRT). */
export function irrToIrt(irr?: number | null): number {
  if (!irr || !Number.isFinite(irr) || irr <= 0) return 0;
  return Math.round(irr / 10);
}

/** Cleans marketplace-specific prefixes/wrappers for better storefront SEO. */
export function buildSeoSuggestedTitle(rawTitle: string): string {
  let clean = normalizePersianText(rawTitle);
  clean = clean
    .replace(/^(مشخصات،?\s*قیمت\s*و\s*خرید|قیمت\s*و\s*خرید|خرید\s*و\s*قیمت|خرید)\s+/i, '')
    .replace(/\s*\|\s*(دیجی‌?کالا|ترب|باسلام|تکنولایف|digikala|torob|basalam|tecnolife).*$/i, '')
    .replace(/\s+-\s+(دیجی‌?کالا|ترب|باسلام|تکنولایف).*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return clean || normalizePersianText(rawTitle);
}

const PERSIAN_COLOR_HEX_MAP: Record<string, string> = {
  مشکی: '#171717',
  سیاه: '#171717',
  سفید: '#ffffff',
  خاکستری: '#6b7280',
  طوسی: '#9ca3af',
  نقره: '#c0c0c0',
  نقرهای: '#c0c0c0',
  طلایی: '#d4af37',
  قرمز: '#ef4444',
  آبی: '#3b82f6',
  سرمهای: '#1e3a8a',
  سبز: '#22c55e',
  زرد: '#eab308',
  بنفش: '#a855f7',
  صورتی: '#ec4899',
  نارنجی: '#f97316',
  قهوهای: '#78350f',
  کرم: '#f5f5dc',
  بژ: '#e5d3b3',
  صحرایی: '#c2a687',
  تیتانیوم: '#878681',
};

function resolveColorHex(title: string, rawHex?: string | null): string {
  if (rawHex && /^#?[0-9a-fA-F]{3,8}$/.test(rawHex.trim())) {
    const h = rawHex.trim();
    return h.startsWith('#') ? h.toLowerCase() : `#${h.toLowerCase()}`;
  }
  const key = normalizeComparisonKey(title);
  for (const [colorWord, hex] of Object.entries(PERSIAN_COLOR_HEX_MAP)) {
    if (key.includes(colorWord)) return hex;
  }
  return '#6b7280';
}

/**
 * Canonical Persian-to-English snake_case attribute code dictionary covering
 * electronics, mobile, laptop, home appliances, apparel, cosmetics, and FMCG.
 */
const PERSIAN_ATTRIBUTE_CODE_DICTIONARY: Record<string, string> = {
  ابعاد: 'dimensions',
  وزن: 'weight',
  رنگ: 'color',
  جنس: 'material',
  جنسبدنه: 'body_material',
  ساختاربدنه: 'body_structure',
  تعدادسیمکارت: 'sim_card_count',
  توضیحاتسیمکارت: 'sim_card_type',
  سایزسیمکارت: 'sim_card_size',
  حافظهداخلی: 'internal_storage',
  مقدارram: 'ram_capacity',
  حافظهرم: 'ram_capacity',
  پشتیبانیارکارتحافظه: 'memory_card_support',
  پشتیبانیسازکارتحافظه: 'memory_card_support',
  پشتیبانیزکارتحافظه: 'memory_card_support',
  'پشتیبازیازکارتحافظه': 'memory_card_support',
  پشتیبانیازکارتحافظه: 'memory_card_support',
  کارتحافظه: 'memory_card',
  تراشه: 'chipset',
  پردازندهمرکزی: 'cpu',
  نوعپردازنده: 'cpu_architecture',
  فرکانسپردازندهمرکزی: 'cpu_frequency',
  پردازندهگرافیکی: 'gpu',
  فناوریصفحهنمایش: 'display_technology',
  نوعصفحهنمایش: 'display_type',
  اندازه: 'screen_size',
  سایزصفحهنمایش: 'screen_size',
  رزولوشن: 'display_resolution',
  رزولوشنصفحهنمایش: 'display_resolution',
  تراکمپیکسلی: 'pixel_density',
  نرخبروزرسانیتصویر: 'refresh_rate',
  نرخنوسازیصفحهنمایش: 'refresh_rate',
  نسبتصفحهنمایشبهبدنه: 'screen_to_body_ratio',
  محافظصفحهنمایش: 'screen_protection',
  شبکههایارتباطی: 'network_bands',
  شبکهارتباطی: 'network_connectivity',
  فناوریاینترنت: 'mobile_network_tech',
  پشتیبانیار5g: 'supports_5g',
  پشتیبانیاز5g: 'supports_5g',
  وایفای: 'wifi',
  وایفا: 'wifi',
  بلوتوث: 'bluetooth',
  نسخهبلوتوث: 'bluetooth_version',
  درگاهارتباطی: 'charging_port',
  فناوریفوکوس: 'focus_technology',
  رزولوشنعکس: 'rear_camera_resolution',
  دوربینهایپشتگوشی: 'rear_cameras',
  دوربینسلفی: 'front_camera',
  فیلمبرداری: 'video_recording',
  سیستمعامل: 'operating_system',
  نسخهسیستمعامل: 'os_version',
  حسگرها: 'sensors',
  مشخصاتباتری: 'battery_specs',
  ظرفیتباتری: 'battery_capacity',
  نوعباتری: 'battery_type',
  قابلیتشارژسریع: 'fast_charging',
  توانشارژ: 'charging_power',
  اقلامهمراه: 'in_box_accessories',
  سالهایمعرفی: 'release_year',
  زمانمعرفی: 'release_date',
  مدل: 'model_number',
  شناسهکالا: 'product_identifier',
  کشورسازنده: 'country_of_origin',
  گارانتی: 'warranty',
  مقاومتدرمقابلآب: 'water_resistance',
  استانداردمقاومت: 'ip_rating',
  سازندهپردازنده: 'cpu_manufacturer',
  سریپردازنده: 'cpu_series',
  ظرفیتحافظهram: 'ram_capacity',
  نوعحافظهram: 'ram_type',
  ظرفیتحافظهداخلی: 'internal_storage',
  نوعحافظهداخلی: 'storage_type',
  دقتصفحهنمایش: 'display_resolution',
  صفحهنمایشمات: 'matte_display',
  صفحهنمایشلمسی: 'touch_screen',
  توانمصرفی: 'power_consumption',
  ولتاژ: 'voltage',
  حجم: 'volume',
  ظرفیت: 'capacity',
  سایز: 'size',
  گروهسنی: 'age_group',
  جنسیت: 'gender',
  رایحه: 'scent_notes',
  نوعرایحه: 'fragrance_type',
  غلظتاسانس: 'fragrance_concentration',
  ماندگاری: 'longevity',
  پخشبو: 'sillage',
};

/** Deterministic 32-bit FNV-1a hex hash so custom Persian keys produce collision-free ASCII codes. */
function fnv1aHex(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Generates a clean, valid, collision-safe English snake_case `code` for any
 * Persian or English attribute name.
 */
export function generateAttributeCode(rawKey: string, usedCodes?: Set<string>): string {
  const compKey = normalizeComparisonKey(rawKey);
  let baseCode = PERSIAN_ATTRIBUTE_CODE_DICTIONARY[compKey];

  if (!baseCode) {
    // Try partial dictionary match if rawKey contains an English term (e.g. "نسخه Wi-Fi")
    const asciiTokens = toEnglishDigits(rawKey)
      .toLowerCase()
      .match(/[a-z0-9]+/g);
    if (asciiTokens && asciiTokens.join('_').length >= 3) {
      baseCode = `spec_${asciiTokens.join('_')}_${fnv1aHex(compKey).slice(0, 4)}`;
    } else {
      baseCode = `attr_${fnv1aHex(compKey)}`;
    }
  }

  baseCode = baseCode
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');

  if (!usedCodes) return baseCode;

  let candidate = baseCode;
  let seq = 2;
  while (usedCodes.has(candidate)) {
    candidate = `${baseCode}_${seq}`;
    seq++;
  }
  usedCodes.add(candidate);
  return candidate;
}

const KNOWN_UNITS: { pattern: RegExp; unit: string }[] = [
  { pattern: /^(\d+(?:\.\d+)?)\s*(میلی‌?آمپر\s*ساعت|mah)$/i, unit: 'mAh' },
  { pattern: /^(\d+(?:\.\d+)?)\s*(گیگابایت|gb)$/i, unit: 'GB' },
  { pattern: /^(\d+(?:\.\d+)?)\s*(ترابایت|tb)$/i, unit: 'TB' },
  { pattern: /^(\d+(?:\.\d+)?)\s*(مگابایت|mb)$/i, unit: 'MB' },
  { pattern: /^(\d+(?:\.\d+)?)\s*(مگاپیکسل|mp)$/i, unit: 'MP' },
  { pattern: /^(\d+(?:\.\d+)?)\s*(اینچ|inch)$/i, unit: 'اینچ' },
  { pattern: /^(\d+(?:\.\d+)?)\s*(هرتز|hz)$/i, unit: 'Hz' },
  { pattern: /^(\d+(?:\.\d+)?)\s*(وات|watt|w)$/i, unit: 'W' },
  { pattern: /^(\d+(?:\.\d+)?)\s*(میلی‌?لیتر|ml)$/i, unit: 'ml' },
  { pattern: /^(\d+(?:\.\d+)?)\s*(لیتر|liter)$/i, unit: 'لیتر' },
  { pattern: /^(\d+(?:\.\d+)?)\s*(گرم|g|gram)$/i, unit: 'گرم' },
  { pattern: /^(\d+(?:\.\d+)?)\s*(کیلوگرم|kg)$/i, unit: 'کیلوگرم' },
  { pattern: /^(\d+(?:\.\d+)?)\s*(میلی‌?متر|mm)$/i, unit: 'mm' },
  { pattern: /^(\d+(?:\.\d+)?)\s*(سانتی‌?متر|cm)$/i, unit: 'cm' },
];

/**
 * Infers the safest, richest EAV `AttributeDataType` + typed value for a crawled spec row
 * without ever losing human-readable detail.
 */
export function inferSpecTypeAndValue(rawValues: string[]): {
  inferredDataType: AttributeDataType;
  inferredUnit?: string;
  parsedInt?: number;
  parsedDecimal?: number;
  parsedBool?: boolean;
  joinedValue: string;
} {
  const cleanedValues = rawValues
    .map((v) => stripHtmlToText(v))
    .map((v) => v.replace(/\s*\n\s*/g, ' ، ').trim())
    .filter(Boolean);

  const joinedValue = cleanedValues.join(' | ');
  if (!joinedValue) {
    return { inferredDataType: 'String', joinedValue: '' };
  }

  // Only infer Boolean when the ENTIRE value is strictly a boolean word (never lose "دارد (نسخه 5.3)")
  if (cleanedValues.length === 1) {
    const singleNorm = normalizeComparisonKey(cleanedValues[0]);
    if (singleNorm === 'دارد' || singleNorm === 'بله' || singleNorm === 'yes' || singleNorm === 'true') {
      return { inferredDataType: 'Boolean', parsedBool: true, joinedValue };
    }
    if (singleNorm === 'ندارد' || singleNorm === 'خیر' || singleNorm === 'no' || singleNorm === 'false') {
      return { inferredDataType: 'Boolean', parsedBool: false, joinedValue };
    }

    const asciiVal = toEnglishDigits(cleanedValues[0]).trim();

    // Pure integer check
    if (/^\d+$/.test(asciiVal)) {
      const n = parseInt(asciiVal, 10);
      if (Number.isSafeInteger(n) && asciiVal.length <= 9) {
        return { inferredDataType: 'Integer', parsedInt: n, joinedValue };
      }
    }

    // Pure decimal check
    if (/^\d+\.\d+$/.test(asciiVal)) {
      const d = parseFloat(asciiVal);
      if (Number.isFinite(d)) {
        return { inferredDataType: 'Decimal', parsedDecimal: d, joinedValue };
      }
    }

    // Number + single recognized unit check (e.g., "5000 میلی‌آمپر ساعت" or "6.9 اینچ")
    for (const { pattern, unit } of KNOWN_UNITS) {
      const m = asciiVal.match(pattern);
      if (m) {
        const numStr = m[1];
        if (numStr.includes('.')) {
          const d = parseFloat(numStr);
          if (Number.isFinite(d)) {
            return {
              inferredDataType: 'Decimal',
              inferredUnit: unit,
              parsedDecimal: d,
              joinedValue,
            };
          }
        } else {
          const n = parseInt(numStr, 10);
          if (Number.isSafeInteger(n)) {
            return {
              inferredDataType: 'Integer',
              inferredUnit: unit,
              parsedInt: n,
              joinedValue,
            };
          }
        }
      }
    }
  }

  return { inferredDataType: 'String', joinedValue };
}

/**
 * Converts a `CrawledSpecAttribute` into a `ProductAttributeValue` matching a target
 * `ResolvedCategoryAttribute` or newly created `AttributeDefinition`.
 */
export function buildProductAttributeValueForSpec(
  spec: CrawledSpecAttribute,
  targetDef: {
    id: number;
    code: string;
    name: string;
    dataType: AttributeDataType;
    options?: { id?: number; value: string; label?: string }[];
  },
): ProductAttributeValue {
  const base: ProductAttributeValue = {
    attributeDefinitionId: targetDef.id,
    attributeCode: targetDef.code,
    attributeName: targetDef.name,
  };

  switch (targetDef.dataType) {
    case 'Boolean': {
      const boolVal =
        spec.parsedBool !== undefined
          ? spec.parsedBool
          : !/ندارد|خیر|false|no/i.test(spec.joinedValue);
      return { ...base, boolValue: boolVal };
    }
    case 'Integer': {
      if (spec.parsedInt !== undefined) {
        return { ...base, intValue: spec.parsedInt };
      }
      const m = toEnglishDigits(spec.joinedValue).match(/-?\d+/);
      const parsed = m ? parseInt(m[0], 10) : null;
      return { ...base, intValue: Number.isFinite(parsed) ? parsed : 0 };
    }
    case 'Decimal': {
      if (spec.parsedDecimal !== undefined) {
        return { ...base, decimalValue: spec.parsedDecimal };
      }
      if (spec.parsedInt !== undefined) {
        return { ...base, decimalValue: spec.parsedInt };
      }
      const m = toEnglishDigits(spec.joinedValue).match(/-?\d+(?:\.\d+)?/);
      const parsed = m ? parseFloat(m[0]) : null;
      return { ...base, decimalValue: Number.isFinite(parsed) ? parsed : 0 };
    }
    case 'Select': {
      const normTarget = normalizeComparisonKey(spec.joinedValue);
      const matchedOpt = targetDef.options?.find(
        (o) =>
          normalizeComparisonKey(o.value) === normTarget ||
          normalizeComparisonKey(o.label) === normTarget,
      );
      if (matchedOpt?.id != null) {
        return { ...base, attributeOptionId: matchedOpt.id };
      }
      return { ...base, stringValue: spec.joinedValue };
    }
    case 'MultiSelect': {
      const parts = spec.rawValues.map((v) => normalizeComparisonKey(stripHtmlToText(v)));
      const matchedIds = (targetDef.options ?? [])
        .filter(
          (o) =>
            o.id != null &&
            (parts.includes(normalizeComparisonKey(o.value)) ||
              parts.includes(normalizeComparisonKey(o.label))),
        )
        .map((o) => o.id!);
      if (matchedIds.length > 0) {
        return { ...base, attributeOptionIds: matchedIds };
      }
      return { ...base, stringValue: spec.joinedValue };
    }
    case 'Date': {
      return { ...base, stringValue: spec.joinedValue };
    }
    case 'String':
    default:
      return { ...base, stringValue: spec.joinedValue };
  }
}

/**
 * Extracts physical dimensions (length, width, height, dimensionUnit) and weight (weight, weightUnit)
 * from Persian or English specification rows (e.g., "163 × 77.6 × 8.25 میلی‌متر", "227 گرم").
 */
export function extractDimensionsAndWeight(specs: CrawledSpecAttribute[]): ProductDimension | null {
  let length = 0;
  let width = 0;
  let height = 0;
  let weight = 0;
  let dimensionUnit: DimensionUnit = 'cm';
  let weightUnit: WeightUnit = 'gram';
  let foundAny = false;

  const detectDimUnit = (txt: string): DimensionUnit | null => {
    const t = normalizePersianText(txt).toLowerCase();
    if (/میلی\s*متر|میلی‌متر|\bmm\b/.test(t)) return 'mm';
    if (/سانتی\s*متر|سانتی‌متر|\bcm\b/.test(t)) return 'cm';
    if (/(^|\s)متر(\s|$)|\bm\b/.test(t) && !/میلی|سانتی/.test(t)) return 'm';
    if (/اینچ|\binch\b|\bin\b/.test(t)) return 'inch';
    if (/فوت|\bft\b/.test(t)) return 'ft';
    return null;
  };

  const detectWeightUnit = (txt: string): WeightUnit | null => {
    const t = normalizePersianText(txt).toLowerCase();
    if (/کیلو\s*گرم|کیلوگرم|\bkg\b/.test(t)) return 'kilogram';
    if (/گرم|\bgram\b|\bg\b/.test(t)) return 'gram';
    if (/مثقال/.test(t)) return 'mithqal';
    if (/اونس|\boz\b/.test(t)) return 'ounce';
    if (/پوند|\blb\b/.test(t)) return 'pound';
    return null;
  };

  for (const spec of specs) {
    const keyComp = normalizeComparisonKey(spec.rawKey);
    const valAscii = toEnglishDigits(spec.joinedValue);

    // 3D dimensions row (e.g. "ابعاد", "ابعاد بدنه", "ابعاد بسته‌بندی")
    if (
      length === 0 &&
      (keyComp === 'ابعاد' || keyComp.startsWith('ابعاد'))
    ) {
      const threeNums = valAscii.match(
        /(\d+(?:\.\d+)?)\s*(?:×|x|X|\*|در)\s*(\d+(?:\.\d+)?)\s*(?:×|x|X|\*|در)\s*(\d+(?:\.\d+)?)/,
      );
      if (threeNums) {
        const nums = [parseFloat(threeNums[1]), parseFloat(threeNums[2]), parseFloat(threeNums[3])];
        if (nums.every((n) => Number.isFinite(n) && n >= 0)) {
          // Sort descending for length >= width >= height convention
          nums.sort((a, b) => b - a);
          [length, width, height] = nums;
          dimensionUnit = detectDimUnit(valAscii) || 'mm';
          spec.isDimensionOrWeight = true;
          foundAny = true;
        }
      }
    }

    // Weight row (e.g. "وزن", "وزن خالص")
    if (
      weight === 0 &&
      (keyComp === 'وزن' || keyComp === 'وزنخالص' || keyComp === 'وزنمحصول')
    ) {
      const wMatch = valAscii.match(/(\d+(?:\.\d+)?)/);
      if (wMatch) {
        const w = parseFloat(wMatch[1]);
        if (Number.isFinite(w) && w > 0) {
          weight = w;
          weightUnit = detectWeightUnit(valAscii) || 'gram';
          spec.isDimensionOrWeight = true;
          foundAny = true;
        }
      }
    }
  }

  if (!foundAny) return null;

  return {
    length,
    width,
    height,
    weight,
    dimensionUnit,
    weightUnit,
  };
}

/** Synthesizes clean, relevant Persian SEO tags from breadcrumbs, brand, and key specs. */
function buildSuggestedSeoTags(
  breadcrumbs: CrawledBreadcrumbNode[],
  brand: CrawledBrandInfo | null,
  keySpecs: CrawledSpecAttribute[],
): string[] {
  const tags = new Set<string>();

  // Skip generic root like "دیجی‌کالا" or "خانه"
  for (const b of breadcrumbs) {
    const t = normalizePersianText(b.title);
    if (t && t.length >= 2 && t.length <= 35 && !/^(خانه|دیجی‌?کالا|محصولات|همه)$/i.test(t)) {
      tags.add(t);
    }
  }

  if (brand?.nameFa) tags.add(normalizePersianText(brand.nameFa));
  if (brand?.nameEn && /^[A-Za-z0-9 +.-]{2,25}$/.test(brand.nameEn.trim())) {
    tags.add(brand.nameEn.trim());
  }

  for (const spec of keySpecs.slice(0, 4)) {
    if (spec.joinedValue && spec.joinedValue.length <= 24 && spec.inferredDataType !== 'Boolean') {
      tags.add(`${spec.normalizedKey} ${spec.joinedValue}`.trim());
    }
    if (tags.size >= 8) break;
  }

  return Array.from(tags).slice(0, 8);
}

/** Extracts first clean URL from Digikala's image `{ url: string[] | string }` structure. */
function pickDigikalaImageUrl(rawImg: unknown): string {
  if (!rawImg) return '';
  if (typeof rawImg === 'string') return rawImg.split('?')[0] || rawImg;
  if (typeof rawImg === 'object') {
    const obj = rawImg as Record<string, unknown>;
    const urlField = obj.url ?? obj.webp_url;
    if (Array.isArray(urlField) && typeof urlField[0] === 'string') {
      return urlField[0];
    }
    if (typeof urlField === 'string') {
      return urlField;
    }
  }
  return '';
}

/**
 * Parses a Digikala v2 product API payload (`https://api.digikala.com/v2/product/{id}/`)
 * into our canonical `CrawledProductPayload`.
 */
type LooseRecord = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function parseDigikalaV2Payload(
  rawJson: unknown,
  source: ParsedSourceUrl,
  fetchedVia: ImportFetchTransport,
): CrawledProductPayload {
  const root = (rawJson && typeof rawJson === 'object' ? rawJson : {}) as LooseRecord;
  const dataNode = root.data && typeof root.data === 'object' ? (root.data as LooseRecord) : root;
  const product =
    dataNode.product && typeof dataNode.product === 'object'
      ? (dataNode.product as LooseRecord)
      : dataNode;

  if (!product || (!product.title_fa && !product.title_en && !product.id)) {
    throw new Error('ساختار داده محصول دیجی‌کالا معتبر نیست یا محصول یافت نشد.');
  }

  const warnings: string[] = [];
  const titleFa = normalizePersianText(product.title_fa || product.title_en || 'محصول بدون نام');
  const titleEn = typeof product.title_en === 'string' ? product.title_en.trim() : undefined;
  const seoSuggestedTitleFa = buildSeoSuggestedTitle(titleFa);

  // 1. Breadcrumbs (exclude root "دیجی‌کالا" or brand leaf if duplicated as category)
  const rawBreadcrumbs: LooseRecord[] = Array.isArray(product.breadcrumb) ? product.breadcrumb : [];
  const brandTitleFa = normalizePersianText(product.brand?.title_fa || '');
  const breadcrumbs: CrawledBreadcrumbNode[] = rawBreadcrumbs
    .map((b) => ({
      id: b?.id,
      title: normalizePersianText(b?.title || ''),
      uri: typeof b?.url?.uri === 'string' ? b.url.uri : undefined,
    }))
    .filter(
      (b) =>
        b.title &&
        !/^(دیجی‌?کالا|خانه|صفحه اصلی)$/i.test(b.title) &&
        // Digikala often appends "گوشی موبایل اپل" as the last SEO landing breadcrumb; prefer real category!
        !(product.category?.title_fa && b.uri?.includes(`/${product.brand?.code?.toLowerCase()}/`)),
    );

  // Ensure product.category.title_fa is represented as the leaf category if breadcrumbs were empty/filtered
  const categoryTitleFa = normalizePersianText(product.category?.title_fa || '');
  if (
    categoryTitleFa &&
    !breadcrumbs.some((b) => normalizeComparisonKey(b.title) === normalizeComparisonKey(categoryTitleFa))
  ) {
    breadcrumbs.push({
      id: product.category?.id,
      title: categoryTitleFa,
    });
  }

  // 2. Brand
  let brand: CrawledBrandInfo | null = null;
  if (product.brand && (product.brand.title_fa || product.brand.title_en)) {
    const bNameFa = normalizePersianText(product.brand.title_fa || product.brand.title_en);
    const bNameEn = typeof product.brand.title_en === 'string' ? product.brand.title_en.trim() : undefined;
    const bLogo = pickDigikalaImageUrl(product.brand.logo);
    const bDesc = stripHtmlToText(product.brand.description);
    brand = {
      id: product.brand.id,
      nameFa: bNameFa || brandTitleFa,
      nameEn: bNameEn,
      code: product.brand.code,
      logoUrl: bLogo || undefined,
      description:
        bDesc && bDesc.length >= 10
          ? bDesc
          : `محصولات رسمی و اصلی برند ${bNameFa}${bNameEn ? ` (${bNameEn})` : ''} در فروشگاه`,
    };
  }

  // 3. Images (Main + Gallery list, deduplicated)
  const images: CrawledImageItem[] = [];
  const seenUrls = new Set<string>();

  const pushImage = (url: string, isMain = false, thumb?: string, caption?: string) => {
    const clean = url.trim();
    if (!clean) return;
    // Strip query resize params on dkstatics so we fetch crisp high-res images before our own WebP resize!
    const canonicalKey = clean.split('?')[0];
    if (seenUrls.has(canonicalKey)) return;
    seenUrls.add(canonicalKey);
    images.push({
      id: `img-${images.length + 1}`,
      url: canonicalKey,
      thumbnailUrl: thumb || clean,
      isMain,
      caption,
    });
  };

  const mainUrl = pickDigikalaImageUrl(product.images?.main);
  if (mainUrl) {
    pushImage(mainUrl, true, product.images?.main?.thumbnail);
  }

  if (Array.isArray(product.images?.list)) {
    for (const item of product.images.list) {
      const u = pickDigikalaImageUrl(item);
      if (u) pushImage(u, images.length === 0, item?.thumbnail);
    }
  }

  // 4. Offers & Variants (Rial -> Toman, URL variant_id matching, Color/Size deduplication)
  const rawVariants: LooseRecord[] = [];
  if (product.default_variant && typeof product.default_variant === 'object') {
    rawVariants.push(product.default_variant);
  }
  if (Array.isArray(product.variants)) {
    for (const v of product.variants) {
      if (v && typeof v === 'object' && !rawVariants.some((rv) => rv.id != null && rv.id === v.id)) {
        rawVariants.push(v);
      }
    }
  }

  const offers: CrawledVariantOffer[] = rawVariants.map((v, idx) => {
    const sellingIrr = Number(v.price?.selling_price ?? 0);
    const rrpIrr = Number(v.price?.rrp_price ?? 0);
    const colorName = v.color?.title ? normalizePersianText(v.color.title) : undefined;
    const colorHex = v.color ? resolveColorHex(colorName || '', v.color.hex_code || v.color.hex) : undefined;
    const sizeName = v.size?.title ? normalizePersianText(v.size.title) : undefined;
    const warrantyName = v.warranty?.title_fa
      ? normalizePersianText(v.warranty.title_fa)
      : v.guarantee?.title
        ? normalizePersianText(v.guarantee.title)
        : undefined;
    const sellerName = v.seller?.title ? normalizePersianText(v.seller.title) : undefined;

    const parts = [colorName, sizeName, warrantyName, sellerName].filter(Boolean);
    return {
      externalVariantId: String(v.id ?? idx + 1),
      title: parts.join(' • ') || `پیشنهاد ${idx + 1}`,
      colorName,
      colorHex,
      sizeName,
      warrantyName,
      sellerName,
      sellerRating: typeof v.seller?.rating?.total_rate === 'number'
        ? Number((v.seller.rating.total_rate / 20).toFixed(1))
        : undefined,
      isOfficialSeller: Boolean(v.seller?.is_official || v.seller?.properties?.is_official),
      isBuyBoxWinner: Boolean(v.is_buy_box_winner || v.id === product.default_variant?.id),
      sellingPriceIrr: sellingIrr > 0 ? sellingIrr : undefined,
      rrpPriceIrr: rrpIrr > 0 ? rrpIrr : undefined,
      sellingPriceIrt: irrToIrt(sellingIrr),
      rrpPriceIrt: rrpIrr > 0 ? irrToIrt(rrpIrr) : undefined,
      discountPercent: typeof v.price?.discount_percent === 'number' ? v.price.discount_percent : undefined,
      orderLimit: typeof v.price?.order_limit === 'number' ? v.price.order_limit : undefined,
      isAvailable: v.status !== 'out_of_stock' && sellingIrr > 0,
    };
  });

  // Match URL ?variant_id=... first, then Buy-Box winner, then first available offer
  let selectedOffer: CrawledVariantOffer | null = null;
  if (source.externalVariantId) {
    selectedOffer =
      offers.find((o) => o.externalVariantId === source.externalVariantId) || null;
    if (!selectedOffer && offers.length > 0) {
      warnings.push(
        `تنوع انتخابی در لینک (کد ${source.externalVariantId}) در لیست فروشندگان فعال نبود؛ قیمت تنوع پیش‌فرض جایگزین شد.`,
      );
    }
  }
  if (!selectedOffer) {
    selectedOffer =
      offers.find((o) => o.isBuyBoxWinner && o.isAvailable) ||
      offers.find((o) => o.isAvailable) ||
      offers[0] ||
      null;
  }

  const basePriceIrt = selectedOffer?.sellingPriceIrt ?? 0;
  const referenceRrpIrt = selectedOffer?.rrpPriceIrt;

  // Build deduplicated customer-facing Variants (Color & Size)
  const variants: ProductVariant[] = [];

  // Color options: merge from offers + top-level product.colors
  const colorMap = new Map<string, { name: string; hex: string; minPriceIrt?: number; available: boolean }>();
  if (Array.isArray(product.colors)) {
    for (const c of product.colors) {
      const cName = normalizePersianText(c?.title || '');
      if (!cName) continue;
      const key = normalizeComparisonKey(cName);
      colorMap.set(key, {
        name: cName,
        hex: resolveColorHex(cName, c?.hex_code || c?.hex),
        available: false,
      });
    }
  }
  for (const offer of offers) {
    if (!offer.colorName) continue;
    const key = normalizeComparisonKey(offer.colorName);
    const prev = colorMap.get(key);
    const nextMinPrice =
      offer.sellingPriceIrt > 0
        ? prev?.minPriceIrt
          ? Math.min(prev.minPriceIrt, offer.sellingPriceIrt)
          : offer.sellingPriceIrt
        : prev?.minPriceIrt;
    colorMap.set(key, {
      name: offer.colorName,
      hex: offer.colorHex || prev?.hex || resolveColorHex(offer.colorName),
      minPriceIrt: nextMinPrice,
      available: Boolean(prev?.available || offer.isAvailable),
    });
  }

  if (colorMap.size > 0) {
    const colorOptions: ProductVariantOption[] = Array.from(colorMap.values()).map((c) => ({
      name: c.name,
      value: c.hex,
      priceAdjustment:
        basePriceIrt > 0 && c.minPriceIrt && c.minPriceIrt > basePriceIrt
          ? c.minPriceIrt - basePriceIrt
          : 0,
      stockQuantity: 0,
      isAvailable: c.available || colorMap.size === 1,
    }));
    variants.push({
      name: 'رنگ',
      type: 'color',
      options: colorOptions,
      required: true,
      displayOrder: 0,
    });
  }

  // Size options: merge from offers + top-level product.sizes
  const sizeMap = new Map<string, { name: string; minPriceIrt?: number; available: boolean }>();
  if (Array.isArray(product.sizes)) {
    for (const s of product.sizes) {
      const sName = normalizePersianText(s?.title || '');
      if (!sName) continue;
      sizeMap.set(normalizeComparisonKey(sName), { name: sName, available: false });
    }
  }
  for (const offer of offers) {
    if (!offer.sizeName) continue;
    const key = normalizeComparisonKey(offer.sizeName);
    const prev = sizeMap.get(key);
    const nextMinPrice =
      offer.sellingPriceIrt > 0
        ? prev?.minPriceIrt
          ? Math.min(prev.minPriceIrt, offer.sellingPriceIrt)
          : offer.sellingPriceIrt
        : prev?.minPriceIrt;
    sizeMap.set(key, {
      name: offer.sizeName,
      minPriceIrt: nextMinPrice,
      available: Boolean(prev?.available || offer.isAvailable),
    });
  }

  if (sizeMap.size > 0) {
    const sizeOptions: ProductVariantOption[] = Array.from(sizeMap.values()).map((s) => ({
      name: s.name,
      value: s.name,
      priceAdjustment:
        basePriceIrt > 0 && s.minPriceIrt && s.minPriceIrt > basePriceIrt
          ? s.minPriceIrt - basePriceIrt
          : 0,
      stockQuantity: 0,
      isAvailable: s.available || sizeMap.size === 1,
    }));
    variants.push({
      name: 'سایز',
      type: 'size',
      options: sizeOptions,
      required: true,
      displayOrder: variants.length,
    });
  }

  // 5. Specifications & Key Attributes
  const keyAttrNames = new Set<string>();
  if (Array.isArray(product.review?.attributes)) {
    for (const ka of product.review.attributes) {
      if (ka?.title) keyAttrNames.add(normalizeComparisonKey(ka.title));
    }
  }

  const specifications: CrawledSpecAttribute[] = [];
  const seenSpecKeys = new Set<string>();
  const usedCodes = new Set<string>();

  const pushSpec = (rawTitle: string, rawVals: unknown[], groupTitle?: string, forceKey = false) => {
    const normTitle = normalizePersianText(rawTitle);
    const compKey = normalizeComparisonKey(normTitle);
    if (!normTitle || !compKey || seenSpecKeys.has(compKey)) return;

    const strVals = rawVals
      .map((v) => (typeof v === 'string' ? v : v != null ? String(v) : ''))
      .filter((v) => v.trim().length > 0);
    if (strVals.length === 0) return;

    const inferred = inferSpecTypeAndValue(strVals);
    if (!inferred.joinedValue) return;

    seenSpecKeys.add(compKey);
    specifications.push({
      id: `spec-${specifications.length + 1}`,
      groupTitle: groupTitle ? normalizePersianText(groupTitle) : undefined,
      rawKey: normTitle,
      normalizedKey: normTitle,
      suggestedCode: generateAttributeCode(normTitle, usedCodes),
      rawValues: strVals,
      joinedValue: inferred.joinedValue,
      inferredDataType: inferred.inferredDataType,
      inferredUnit: inferred.inferredUnit,
      parsedInt: inferred.parsedInt,
      parsedDecimal: inferred.parsedDecimal,
      parsedBool: inferred.parsedBool,
      isKeySpec: forceKey || keyAttrNames.has(compKey) || specifications.length < 10,
    });
  };

  if (Array.isArray(product.specifications)) {
    for (const group of product.specifications) {
      const gTitle = typeof group?.title === 'string' ? group.title : undefined;
      if (Array.isArray(group?.attributes)) {
        for (const attr of group.attributes) {
          const vals = Array.isArray(attr?.values) ? attr.values : attr?.value ? [attr.value] : [];
          pushSpec(attr?.title || '', vals, gTitle);
        }
      }
    }
  }

  // Fallback to review.attributes if specifications array was empty
  if (Array.isArray(product.review?.attributes)) {
    for (const attr of product.review.attributes) {
      const vals = Array.isArray(attr?.values) ? attr.values : attr?.value ? [attr.value] : [];
      pushSpec(attr?.title || '', vals, 'ویژگی‌های کلیدی', true);
    }
  }

  // 6. Extract Dimensions & Weight
  const dimensions = extractDimensionsAndWeight(specifications);

  // 7. Editorial Content Blocks & Descriptions (Tab 1 description + Tab 2 blog blocks)
  const contentBlocks: ProductContentBlock[] = [];
  const reviewDesc = stripHtmlToText(product.review?.description);
  const expertDesc = stripHtmlToText(product.expert_reviews?.description);

  if (reviewDesc) {
    contentBlocks.push({
      id: 'cb-intro-h',
      type: 'heading',
      text: `معرفی ${seoSuggestedTitleFa}`,
      sortOrder: contentBlocks.length,
    });
    contentBlocks.push({
      id: 'cb-intro-p',
      type: 'paragraph',
      text: reviewDesc,
      sortOrder: contentBlocks.length,
    });
  } else if (expertDesc) {
    contentBlocks.push({
      id: 'cb-exp-h',
      type: 'heading',
      text: `بررسی تخصصی ${seoSuggestedTitleFa}`,
      sortOrder: contentBlocks.length,
    });
    contentBlocks.push({
      id: 'cb-exp-p',
      type: 'paragraph',
      text: expertDesc,
      sortOrder: contentBlocks.length,
    });
  }

  if (Array.isArray(product.expert_reviews?.review_sections)) {
    for (const sec of product.expert_reviews.review_sections.slice(0, 6)) {
      const secTitle = stripHtmlToText(sec?.title);
      if (secTitle) {
        contentBlocks.push({
          id: `cb-sec-h-${contentBlocks.length}`,
          type: 'heading',
          text: secTitle,
          sortOrder: contentBlocks.length,
        });
      }
      if (Array.isArray(sec?.sections)) {
        for (const sub of sec.sections) {
          const txt = stripHtmlToText(sub?.text);
          if (txt && txt.length > 15) {
            contentBlocks.push({
              id: `cb-sec-p-${contentBlocks.length}`,
              type: 'paragraph',
              text: txt,
              sortOrder: contentBlocks.length,
            });
          }
          const subImg = pickDigikalaImageUrl(sub?.image);
          if (subImg && contentBlocks.filter((b) => b.type === 'image').length < 4) {
            contentBlocks.push({
              id: `cb-sec-img-${contentBlocks.length}`,
              type: 'image',
              image: subImg.split('?')[0],
              caption: secTitle || seoSuggestedTitleFa,
              sortOrder: contentBlocks.length,
            });
          }
        }
      }
    }
  }

  // Synthesize rich SEO description if review text is absent
  const keySpecsSummary = specifications
    .filter((s) => s.isKeySpec && !s.isDimensionOrWeight)
    .slice(0, 6)
    .map((s) => `${s.normalizedKey}: ${s.joinedValue}`)
    .join(' | ');

  const shortDescription =
    reviewDesc ||
    expertDesc ||
    [
      seoSuggestedTitleFa,
      titleEn ? `(${titleEn})` : '',
      brand?.nameFa ? `محصولی از برند ${brand.nameFa}` : '',
      categoryTitleFa ? `در دسته‌بندی ${categoryTitleFa}` : '',
      keySpecsSummary ? `— مشخصات شاخص: ${keySpecsSummary}` : '',
    ]
      .filter(Boolean)
      .join(' ');

  const marketableStatus: CrawledProductPayload['marketableStatus'] =
    product.status === 'marketable' && basePriceIrt > 0
      ? 'available'
      : product.status === 'out_of_stock'
        ? 'out_of_stock'
        : 'unavailable';

  const suggestedTags = buildSuggestedSeoTags(
    breadcrumbs,
    brand,
    specifications.filter((s) => s.isKeySpec),
  );

  return {
    source,
    titleFa,
    titleEn,
    seoSuggestedTitleFa,
    shortDescription,
    fullDescription: expertDesc || reviewDesc || shortDescription,
    suggestedTags,
    breadcrumbs,
    brand,
    images,
    contentBlocks,
    dimensions,
    variants,
    offers,
    selectedOffer,
    referencePriceIrt: basePriceIrt,
    referenceRrpIrt,
    specifications,
    sellerReference: selectedOffer
      ? {
          name: selectedOffer.sellerName,
          rating: selectedOffer.sellerRating,
          warranty: selectedOffer.warrantyName,
          isOfficial: selectedOffer.isOfficialSeller,
        }
      : undefined,
    marketableStatus,
    warnings,
    fetchedVia,
  };
}

/**
 * Parses generic e-commerce HTML or Schema.org `Product` JSON-LD / OpenGraph metadata
 * (supports Torob, Basalam, Tecnolife, WooCommerce, Shopify, and custom storefronts).
 */
export function parseGenericHtmlOrJsonLd(
  rawContent: string,
  source: ParsedSourceUrl,
  fetchedVia: ImportFetchTransport,
): CrawledProductPayload {
  const trimmed = rawContent.trim();

  // If rawContent is JSON, check if it's Digikala v2 JSON or a JSON-LD Product object
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsedJson = JSON.parse(trimmed);
      if (parsedJson?.data?.product || (parsedJson?.product && parsedJson?.product?.title_fa)) {
        return parseDigikalaV2Payload(parsedJson, source, fetchedVia);
      }
      return buildPayloadFromJsonLdNodes(
        Array.isArray(parsedJson) ? parsedJson : [parsedJson],
        '',
        source,
        fetchedVia,
      );
    } catch (e) {
      if (e instanceof Error && e.message.includes('دیجی‌کالا')) throw e;
      throw new Error('متن JSON واردشده معتبر نیست.');
    }
  }

  // Extract all <script type="application/ld+json"> blocks from HTML
  const ldJsonNodes: LooseRecord[] = [];
  const scriptRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(trimmed)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      if (Array.isArray(parsed)) ldJsonNodes.push(...parsed);
      else if (parsed?.['@graph'] && Array.isArray(parsed['@graph'])) ldJsonNodes.push(...parsed['@graph']);
      else if (parsed) ldJsonNodes.push(parsed);
    } catch {
      // Ignore malformed third-party ld+json blocks
    }
  }

  return buildPayloadFromJsonLdNodes(ldJsonNodes, trimmed, source, fetchedVia);
}

function readMetaTag(html: string, key: string): string {
  if (!html) return '';
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m =
    html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i')) ||
    html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, 'i'));
  return m?.[1] ? stripHtmlToText(m[1]) : '';
}

function buildPayloadFromJsonLdNodes(
  nodes: LooseRecord[],
  html: string,
  source: ParsedSourceUrl,
  fetchedVia: ImportFetchTransport,
): CrawledProductPayload {
  const productNode = nodes.find((n) => {
    const t = Array.isArray(n?.['@type']) ? n['@type'].join(' ') : String(n?.['@type'] || '');
    return /\bProduct\b/i.test(t);
  });

  const breadcrumbNode = nodes.find((n) => {
    const t = Array.isArray(n?.['@type']) ? n['@type'].join(' ') : String(n?.['@type'] || '');
    return /\bBreadcrumbList\b/i.test(t);
  });

  const ogTitle = readMetaTag(html, 'og:title') || readMetaTag(html, 'twitter:title');
  const htmlTitle = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const rawTitle =
    productNode?.name ||
    ogTitle ||
    (htmlTitle ? stripHtmlToText(htmlTitle) : '');

  if (!rawTitle) {
    throw new Error('اطلاعات ساخت‌یافته محصول در این صفحه یافت نشد.');
  }

  const titleFa = normalizePersianText(rawTitle);
  const seoSuggestedTitleFa = buildSeoSuggestedTitle(titleFa);
  const rawDesc =
    stripHtmlToText(productNode?.description) ||
    readMetaTag(html, 'og:description') ||
    readMetaTag(html, 'description') ||
    seoSuggestedTitleFa;

  // Breadcrumbs
  const breadcrumbs: CrawledBreadcrumbNode[] = [];
  if (Array.isArray(breadcrumbNode?.itemListElement)) {
    for (const el of breadcrumbNode.itemListElement) {
      const name = normalizePersianText(el?.name || el?.item?.name || '');
      if (name && !/^(خانه|صفحه اصلی|home)$/i.test(name) && name !== titleFa) {
        breadcrumbs.push({ title: name, uri: el?.item?.['@id'] || el?.item });
      }
    }
  }
  if (breadcrumbs.length === 0 && typeof productNode?.category === 'string') {
    for (const part of productNode.category.split(/[>/›»]/)) {
      const clean = normalizePersianText(part);
      if (clean) breadcrumbs.push({ title: clean });
    }
  }

  // Brand
  let brand: CrawledBrandInfo | null = null;
  const rawBrandName =
    typeof productNode?.brand === 'string'
      ? productNode.brand
      : productNode?.brand?.name || readMetaTag(html, 'product:brand');
  if (rawBrandName) {
    const bName = normalizePersianText(rawBrandName);
    brand = {
      nameFa: bName,
      logoUrl: typeof productNode?.brand?.logo === 'string' ? productNode.brand.logo : undefined,
      description: `محصولات برند ${bName} در فروشگاه`,
    };
  }

  // Images
  const images: CrawledImageItem[] = [];
  const rawImages: string[] = [];
  if (Array.isArray(productNode?.image)) {
    for (const img of productNode.image) {
      if (typeof img === 'string') rawImages.push(img);
      else if (typeof img?.url === 'string') rawImages.push(img.url);
    }
  } else if (typeof productNode?.image === 'string') {
    rawImages.push(productNode.image);
  } else if (typeof productNode?.image?.url === 'string') {
    rawImages.push(productNode.image.url);
  }
  const ogImg = readMetaTag(html, 'og:image');
  if (ogImg) rawImages.push(ogImg);

  const seenImg = new Set<string>();
  for (const u of rawImages) {
    const clean = u.trim();
    if (!clean || seenImg.has(clean)) continue;
    seenImg.add(clean);
    images.push({
      id: `img-${images.length + 1}`,
      url: clean,
      thumbnailUrl: clean,
      isMain: images.length === 0,
    });
  }

  // Offers & Price
  const rawOffers = Array.isArray(productNode?.offers)
    ? productNode.offers
    : productNode?.offers?.offers && Array.isArray(productNode.offers.offers)
      ? productNode.offers.offers
      : productNode?.offers
        ? [productNode.offers]
        : [];

  const metaPrice = readMetaTag(html, 'product:price:amount') || readMetaTag(html, 'og:price:amount');
  const metaCurrency = (
    readMetaTag(html, 'product:price:currency') ||
    readMetaTag(html, 'og:price:currency') ||
    'IRR'
  ).toUpperCase();

  const offers: CrawledVariantOffer[] = rawOffers.map((o: LooseRecord, idx: number) => {
    const rawNum = Number(toEnglishDigits(String(o?.price ?? o?.lowPrice ?? 0)).replace(/,/g, ''));
    const curr = String(o?.priceCurrency || metaCurrency || 'IRR').toUpperCase();
    const priceIrt = curr === 'IRR' ? irrToIrt(rawNum) : Math.round(rawNum);
    const avail = !/OutOfStock|Discontinued/i.test(String(o?.availability || ''));
    return {
      externalVariantId: String(o?.sku || idx + 1),
      title: normalizePersianText(o?.name || `پیشنهاد ${idx + 1}`),
      sellerName: typeof o?.seller?.name === 'string' ? normalizePersianText(o.seller.name) : undefined,
      sellingPriceIrr: curr === 'IRR' ? rawNum : priceIrt * 10,
      sellingPriceIrt: priceIrt,
      isBuyBoxWinner: idx === 0,
      isAvailable: avail && priceIrt > 0,
    };
  });

  if (offers.length === 0 && metaPrice) {
    const rawNum = Number(toEnglishDigits(metaPrice).replace(/,/g, ''));
    if (Number.isFinite(rawNum) && rawNum > 0) {
      const priceIrt = metaCurrency === 'IRR' ? irrToIrt(rawNum) : Math.round(rawNum);
      offers.push({
        externalVariantId: '1',
        title: 'قیمت صفحه محصول',
        sellingPriceIrr: metaCurrency === 'IRR' ? rawNum : priceIrt * 10,
        sellingPriceIrt: priceIrt,
        isBuyBoxWinner: true,
        isAvailable: true,
      });
    }
  }

  const selectedOffer = offers.find((o) => o.isAvailable) || offers[0] || null;

  // Specifications from schema.org `additionalProperty`
  const specifications: CrawledSpecAttribute[] = [];
  const usedCodes = new Set<string>();
  if (Array.isArray(productNode?.additionalProperty)) {
    for (const prop of productNode.additionalProperty) {
      const k = normalizePersianText(prop?.name || '');
      const v = prop?.value != null ? String(prop.value) : '';
      if (!k || !v) continue;
      const inferred = inferSpecTypeAndValue([v]);
      specifications.push({
        id: `spec-${specifications.length + 1}`,
        rawKey: k,
        normalizedKey: k,
        suggestedCode: generateAttributeCode(k, usedCodes),
        rawValues: [v],
        joinedValue: inferred.joinedValue,
        inferredDataType: inferred.inferredDataType,
        inferredUnit: inferred.inferredUnit,
        parsedInt: inferred.parsedInt,
        parsedDecimal: inferred.parsedDecimal,
        parsedBool: inferred.parsedBool,
        isKeySpec: specifications.length < 10,
      });
    }
  }

  const dimensions = extractDimensionsAndWeight(specifications);
  const contentBlocks: ProductContentBlock[] = rawDesc
    ? [
        { id: 'cb-g-h', type: 'heading', text: `معرفی ${seoSuggestedTitleFa}`, sortOrder: 0 },
        { id: 'cb-g-p', type: 'paragraph', text: rawDesc, sortOrder: 1 },
      ]
    : [];

  return {
    source,
    titleFa,
    titleEn: typeof productNode?.mpn === 'string' ? productNode.mpn : undefined,
    seoSuggestedTitleFa,
    shortDescription: rawDesc.length >= 5 ? rawDesc : `${seoSuggestedTitleFa} - محصول اصلی`,
    fullDescription: rawDesc,
    suggestedTags: buildSuggestedSeoTags(breadcrumbs, brand, specifications),
    breadcrumbs,
    brand,
    images,
    contentBlocks,
    dimensions,
    variants: [],
    offers,
    selectedOffer,
    referencePriceIrt: selectedOffer?.sellingPriceIrt ?? 0,
    referenceRrpIrt: selectedOffer?.rrpPriceIrt,
    specifications,
    sellerReference: selectedOffer?.sellerName ? { name: selectedOffer.sellerName } : undefined,
    marketableStatus: selectedOffer?.isAvailable ? 'available' : 'unavailable',
    warnings: [],
    fetchedVia,
  };
}
