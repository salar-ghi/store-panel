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

/** Multi-line Persian normalization that preserves intentional paragraph breaks. */
export function normalizePersianMultiline(input?: string | null): string {
  if (!input) return '';
  return input
    .replace(/\u064A|\u0649/g, 'ی')
    .replace(/\u0643/g, 'ک')
    .replace(/\u0629|\u06C0/g, 'ه')
    .replace(/\u200c{2,}/g, '\u200c')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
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
  return normalizePersianMultiline(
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
      .replace(/&gt;/gi, '>'),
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

type LooseRecord = Record<string, unknown>;

function asRecord(val: unknown): LooseRecord | null {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as LooseRecord) : null;
}

function asArray(val: unknown): unknown[] {
  return Array.isArray(val) ? val : [];
}

function asNonEmptyString(val: unknown): string {
  return typeof val === 'string' && val.trim() ? val.trim() : '';
}

function parseNumericValue(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string' && val.trim()) {
    const cleaned = toEnglishDigits(val).replace(/[٬,\s]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

/**
 * Normalizes an image URL by stripping query/hash parameters, upgrading Digikala CDN
 * URLs to HTTPS, and computing a canonical deduplication key based on path.
 */
export function canonicalizeImageUrl(rawUrl: string): {
  cleanUrl: string;
  dedupeKey: string;
  rawUrl: string;
} {
  const trimmed = rawUrl.trim();
  if (
    !trimmed ||
    /^javascript:/i.test(trimmed) ||
    /^about:/i.test(trimmed) ||
    /^data:image\/svg\+xml/i.test(trimmed) ||
    trimmed.startsWith('data:image/gif;base64,R0lGODlhAQAB')
  ) {
    return { cleanUrl: '', dedupeKey: '', rawUrl: trimmed };
  }

  let normalized = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  normalized = normalized.split('#')[0].split('?')[0].trim();
  if (!normalized) {
    return { cleanUrl: '', dedupeKey: '', rawUrl: trimmed };
  }

  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();
    const cleanPath = parsed.pathname.replace(/\/+$/, '').toLowerCase();
    if (host === 'digikala.com' || host.endsWith('.digikala.com')) {
      parsed.protocol = 'https:';
      return {
        cleanUrl: parsed.toString(),
        dedupeKey: cleanPath || parsed.toString().toLowerCase(),
        rawUrl: trimmed,
      };
    }
    return {
      cleanUrl: parsed.toString(),
      dedupeKey: `${host}${cleanPath}` || parsed.toString().toLowerCase(),
      rawUrl: trimmed,
    };
  } catch {
    return {
      cleanUrl: normalized,
      dedupeKey: normalized.toLowerCase(),
      rawUrl: trimmed,
    };
  }
}

function extractFirstImageUrlString(rawImg: unknown, depth = 0): string {
  if (!rawImg || depth > 2) return '';
  if (typeof rawImg === 'string') return rawImg.trim();
  if (Array.isArray(rawImg)) {
    for (const item of rawImg) {
      const hit = extractFirstImageUrlString(item, depth + 1);
      if (hit) return hit;
    }
    return '';
  }
  const obj = asRecord(rawImg);
  if (!obj) return '';
  const candidates = [
    obj.url,
    obj.webp_url,
    obj.image,
    obj.src,
    obj.image_url,
    obj.thumbnail_url,
    obj.thumbnail,
  ];
  for (const cand of candidates) {
    const hit = extractFirstImageUrlString(cand, depth + 1);
    if (hit) return hit;
  }
  return '';
}

/** Extracts canonical URL (without query params) from Digikala's image structures. */
function pickDigikalaImageUrl(rawImg: unknown): string {
  const raw = extractFirstImageUrlString(rawImg);
  return raw ? canonicalizeImageUrl(raw).cleanUrl : '';
}

function pickDigikalaThumbUrl(rawImg: unknown): string | undefined {
  const obj = asRecord(rawImg);
  const explicitThumb = obj ? extractFirstImageUrlString(obj.thumbnail ?? obj.thumbnail_url) : '';
  if (explicitThumb) return explicitThumb;
  const raw = extractFirstImageUrlString(rawImg);
  return raw || undefined;
}

interface HtmlSegment {
  type: 'heading' | 'paragraph' | 'image';
  text?: string;
  imageUrl?: string;
  rawImageUrl?: string;
  caption?: string;
}

function extractAttrFromTag(tag: string, attrName: string): string {
  const match = tag.match(new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return (match?.[1] ?? match?.[2] ?? match?.[3] ?? '').trim();
}

/**
 * Splits rich HTML (e.g. Digikala review/expert_reviews HTML) into ordered heading,
 * paragraph, and canonicalized image segments without losing inline review images.
 */
function extractHtmlBlocksAndImages(html?: string | null): HtmlSegment[] {
  if (!html || typeof html !== 'string') return [];
  const cleanedHtml = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .trim();
  if (!cleanedHtml) return [];

  const segments: HtmlSegment[] = [];
  const tokenRegex = /<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>|<img\b[^>]*>/gi;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  const pushTextChunk = (chunk: string) => {
    const plain = stripHtmlToText(chunk);
    if (!plain) return;
    segments.push({ type: 'paragraph', text: plain });
  };

  while ((match = tokenRegex.exec(cleanedHtml)) !== null) {
    if (match.index > lastIdx) {
      pushTextChunk(cleanedHtml.slice(lastIdx, match.index));
    }
    const fullTag = match[0];
    if (/^<img\b/i.test(fullTag)) {
      const rawSrc =
        extractAttrFromTag(fullTag, 'data-src') ||
        extractAttrFromTag(fullTag, 'data-original') ||
        extractAttrFromTag(fullTag, 'src');
      const alt = stripHtmlToText(extractAttrFromTag(fullTag, 'alt'));
      const { cleanUrl, rawUrl } = canonicalizeImageUrl(rawSrc);
      if (cleanUrl) {
        segments.push({
          type: 'image',
          imageUrl: cleanUrl,
          rawImageUrl: rawUrl,
          caption: alt || undefined,
        });
      }
    } else {
      const headingText = stripHtmlToText(match[1] || '');
      if (headingText) {
        segments.push({ type: 'heading', text: headingText });
      }
    }
    lastIdx = match.index + fullTag.length;
  }

  if (lastIdx < cleanedHtml.length) {
    pushTextChunk(cleanedHtml.slice(lastIdx));
  }

  return segments;
}

interface ExtractedExpertAttrs {
  pros: string[];
  cons: string[];
  otherGroups: { title: string; items: string[] }[];
}

function collectStringItems(raw: unknown): string[] {
  if (typeof raw === 'string') {
    const clean = stripHtmlToText(raw);
    return clean ? [clean] : [];
  }
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string') {
      const clean = stripHtmlToText(entry);
      if (clean) out.push(clean);
    } else {
      const rec = asRecord(entry);
      if (!rec) continue;
      const val = stripHtmlToText(asNonEmptyString(rec.title ?? rec.text ?? rec.value ?? rec.name));
      if (val) out.push(val);
    }
  }
  return out;
}

function extractExpertReviewAttributes(
  expertReviews: LooseRecord | null,
  product: LooseRecord,
): ExtractedExpertAttrs {
  const pros: string[] = [];
  const cons: string[] = [];
  const otherGroups: { title: string; items: string[] }[] = [];
  const seenPros = new Set<string>();
  const seenCons = new Set<string>();

  const pushPro = (text: string) => {
    const norm = normalizePersianText(text);
    const key = normalizeComparisonKey(norm);
    if (norm && key && !seenPros.has(key)) {
      seenPros.add(key);
      pros.push(norm);
    }
  };
  const pushCon = (text: string) => {
    const norm = normalizePersianText(text);
    const key = normalizeComparisonKey(norm);
    if (norm && key && !seenCons.has(key)) {
      seenCons.add(key);
      cons.push(norm);
    }
  };

  const inspectObjectProsCons = (obj: LooseRecord | null) => {
    if (!obj) return;
    for (const item of collectStringItems(obj.advantages ?? obj.pros ?? obj.positive)) {
      pushPro(item);
    }
    for (const item of collectStringItems(obj.disadvantages ?? obj.cons ?? obj.negative)) {
      pushCon(item);
    }
  };

  inspectObjectProsCons(expertReviews);
  inspectObjectProsCons(asRecord(product.review));
  inspectObjectProsCons(product);

  const rawAttrs = expertReviews?.attributes;
  if (Array.isArray(rawAttrs)) {
    for (const entry of rawAttrs) {
      if (typeof entry === 'string') {
        const clean = stripHtmlToText(entry);
        if (clean) otherGroups.push({ title: 'نکات بررسی تخصصی', items: [clean] });
        continue;
      }
      const rec = asRecord(entry);
      if (!rec) continue;
      const title = stripHtmlToText(asNonEmptyString(rec.title ?? rec.key ?? rec.name));
      const attrType = asNonEmptyString(rec.type ?? rec.sentiment ?? rec.kind).toLowerCase();
      const vals = collectStringItems(
        rec.values ?? (rec.value != null ? [rec.value] : rec.items ?? []),
      );
      const titleKey = normalizeComparisonKey(title);

      if (
        attrType === 'advantage' ||
        attrType === 'advantages' ||
        attrType === 'pro' ||
        attrType === 'pros' ||
        attrType === 'positive' ||
        titleKey.includes('نقاطقوت') ||
        titleKey === 'مزایا'
      ) {
        if (vals.length > 0) vals.forEach(pushPro);
        else if (title) pushPro(title);
      } else if (
        attrType === 'disadvantage' ||
        attrType === 'disadvantages' ||
        attrType === 'con' ||
        attrType === 'cons' ||
        attrType === 'negative' ||
        titleKey.includes('نقاطضعف') ||
        titleKey === 'معایب'
      ) {
        if (vals.length > 0) vals.forEach(pushCon);
        else if (title) pushCon(title);
      } else if (title && vals.length > 0) {
        otherGroups.push({ title, items: vals });
      } else if (title) {
        otherGroups.push({ title: 'نکات بررسی تخصصی', items: [title] });
      }
    }
  } else {
    inspectObjectProsCons(asRecord(rawAttrs));
  }

  return { pros, cons, otherGroups };
}

function scoreDigikalaProductCandidate(cand: LooseRecord, preferredProductId?: string): number {
  const hasTitle = Boolean(asNonEmptyString(cand.title_fa) || asNonEmptyString(cand.title_en));
  const hasId = cand.id != null;
  if (!hasTitle && !(hasId && (cand.variants || cand.default_variant || cand.images || cand.specifications))) {
    return -1;
  }
  let score = hasTitle ? 10 : 1;
  if (preferredProductId && cand.id != null && String(cand.id) === String(preferredProductId)) {
    score += 100;
  }
  if (Array.isArray(cand.variants) && cand.variants.length > 0) score += 25;
  if (asRecord(cand.default_variant)) score += 15;
  if (Array.isArray(cand.specifications) && cand.specifications.length > 0) score += 15;
  if (asRecord(cand.expert_reviews) || asRecord(cand.review)) score += 15;
  if (asRecord(cand.images)) score += 10;
  if (Array.isArray(cand.breadcrumb) && cand.breadcrumb.length > 0) score += 5;
  return score;
}

function looksLikeJsonLdPayload(raw: unknown): boolean {
  if (Array.isArray(raw)) {
    return raw.some((item) => {
      const rec = asRecord(item);
      return Boolean(rec && (rec['@type'] || rec['@context']));
    });
  }
  const rec = asRecord(raw);
  if (!rec) return false;
  return Boolean(rec['@type'] || rec['@context'] || Array.isArray(rec['@graph']));
}

function extractDigikalaProductNode(
  rawJson: unknown,
  preferredProductId?: string,
): { product: LooseRecord; dataNode: LooseRecord } | null {
  const root = asRecord(rawJson);
  if (!root) return null;

  const candidates: { product: LooseRecord; dataNode: LooseRecord; score: number }[] = [];
  const consider = (productCandidate: unknown, dataNodeCandidate: unknown) => {
    const pRec = asRecord(productCandidate);
    if (!pRec) return;
    const score = scoreDigikalaProductCandidate(pRec, preferredProductId);
    if (score >= 0) {
      candidates.push({
        product: pRec,
        dataNode: asRecord(dataNodeCandidate) ?? pRec,
        score,
      });
    }
  };

  // 1. Direct Digikala v2 API paths
  const rootData = asRecord(root.data);
  if (rootData) {
    consider(rootData.product, rootData);
  }
  consider(root.product, root);

  // 2. Next.js __NEXT_DATA__ paths (pageProps, dehydratedState.queries, initialState)
  const props = asRecord(root.props);
  const pageProps = asRecord(props?.pageProps) ?? asRecord(root.pageProps);
  if (pageProps) {
    const ppData = asRecord(pageProps.data);
    if (ppData) consider(ppData.product, ppData);
    consider(pageProps.product, pageProps);
    const ppProductData = asRecord(pageProps.productData);
    if (ppProductData) {
      consider(ppProductData.product ?? ppProductData, ppProductData);
    }
    const ppInitState = asRecord(pageProps.initialState);
    if (ppInitState) consider(ppInitState.product, ppInitState);
    const ppInitData = asRecord(pageProps.initialData);
    if (ppInitData) consider(ppInitData.product, ppInitData);

    const dehydrated = asRecord(pageProps.dehydratedState) ?? asRecord(root.dehydratedState);
    const queries = asArray(dehydrated?.queries);
    for (const q of queries) {
      const qRec = asRecord(q);
      const state = asRecord(qRec?.state);
      const qData = asRecord(state?.data);
      if (!qData) continue;
      const qInnerData = asRecord(qData.data);
      if (qInnerData) consider(qInnerData.product, qInnerData);
      consider(qData.product, qData);
      consider(qData, qData);
    }
  }

  // Also check top-level dehydratedState if unwrapped
  const topDehydrated = asRecord(root.dehydratedState);
  for (const q of asArray(topDehydrated?.queries)) {
    const state = asRecord(asRecord(q)?.state);
    const qData = asRecord(state?.data);
    if (!qData) continue;
    const qInnerData = asRecord(qData.data);
    if (qInnerData) consider(qInnerData.product, qInnerData);
    consider(qData.product, qData);
    consider(qData, qData);
  }

  // 3. Direct product object fallback (not JSON-LD)
  if (candidates.length === 0 && !looksLikeJsonLdPayload(root)) {
    consider(root, root);
  }

  // 4. Bounded recursive fallback for unusual __NEXT_DATA__ nesting
  if (candidates.length === 0 && !looksLikeJsonLdPayload(root)) {
    const visited = new WeakSet<object>();
    const walk = (node: unknown, parent: LooseRecord | null, depth: number) => {
      if (depth > 6 || !node || typeof node !== 'object') return;
      if (visited.has(node)) return;
      visited.add(node);
      if (Array.isArray(node)) {
        for (const item of node) walk(item, parent, depth + 1);
        return;
      }
      const rec = node as LooseRecord;
      if (typeof rec.title_fa === 'string' && (rec.images || rec.variants || rec.default_variant || rec.specifications)) {
        consider(rec, parent ?? rec);
      }
      for (const val of Object.values(rec)) {
        walk(val, rec, depth + 1);
      }
    };
    walk(root, null, 0);
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return { product: candidates[0].product, dataNode: candidates[0].dataNode };
}

function extractNextDataJsonFromHtml(html: string): unknown | null {
  const nextDataRegex = /<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i;
  const match = html.match(nextDataRegex);
  if (!match?.[1]) return null;
  try {
    return JSON.parse(match[1].trim());
  } catch {
    return null;
  }
}

function extractJsonLdNodesFromHtml(html: string): LooseRecord[] {
  const ldJsonNodes: LooseRecord[] = [];
  const scriptRegex = /<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const parsed: unknown = JSON.parse(match[1].trim());
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const rec = asRecord(item);
          if (rec) ldJsonNodes.push(rec);
        }
      } else {
        const rec = asRecord(parsed);
        if (rec && Array.isArray(rec['@graph'])) {
          for (const item of rec['@graph']) {
            const graphRec = asRecord(item);
            if (graphRec) ldJsonNodes.push(graphRec);
          }
        } else if (rec) {
          ldJsonNodes.push(rec);
        }
      }
    } catch {
      // Ignore malformed third-party ld+json blocks
    }
  }
  return ldJsonNodes;
}

function extractVariantSku(
  variant: LooseRecord,
  productId: unknown,
  variantId: string,
): string {
  const rawSku = asNonEmptyString(
    variant.sku ??
      variant.dkpc ??
      variant.seller_sku ??
      variant.code ??
      asRecord(variant.seller_stock)?.sku,
  );
  if (rawSku) return rawSku;
  const pid = productId != null && String(productId).trim() ? String(productId).trim() : '';
  return pid ? `DKP-${pid}-${variantId}` : `DKPC-${variantId}`;
}

/**
 * Parses a Digikala v2 product API payload (`https://api.digikala.com/v2/product/{id}/`),
 * `__NEXT_DATA__` SSR payload, or JSON-LD fallback payload into `CrawledProductPayload`.
 */
export function parseDigikalaV2Payload(
  rawJson: unknown,
  source: ParsedSourceUrl,
  fetchedVia: ImportFetchTransport,
): CrawledProductPayload {
  // Handle string input (HTML with __NEXT_DATA__/JSON-LD or JSON string)
  if (typeof rawJson === 'string') {
    return parseGenericHtmlOrJsonLd(rawJson, source, fetchedVia);
  }

  const extracted = extractDigikalaProductNode(rawJson, source.externalProductId);
  if (!extracted) {
    if (looksLikeJsonLdPayload(rawJson)) {
      const nodes: LooseRecord[] = [];
      if (Array.isArray(rawJson)) {
        for (const n of rawJson) {
          const r = asRecord(n);
          if (r) nodes.push(r);
        }
      } else {
        const r = asRecord(rawJson);
        if (r && Array.isArray(r['@graph'])) {
          for (const g of r['@graph']) {
            const gr = asRecord(g);
            if (gr) nodes.push(gr);
          }
        } else if (r) {
          nodes.push(r);
        }
      }
      return buildPayloadFromJsonLdNodes(nodes, '', source, fetchedVia);
    }
    throw new Error('ساختار داده محصول دیجی‌کالا معتبر نیست یا محصول یافت نشد.');
  }

  const { product, dataNode } = extracted;
  const warnings: string[] = [];
  const rawTitleFa = asNonEmptyString(product.title_fa) || asNonEmptyString(product.title_en);
  const titleFa = normalizePersianText(rawTitleFa || 'محصول بدون نام');
  const titleEn = asNonEmptyString(product.title_en) || undefined;
  const seoSuggestedTitleFa = buildSeoSuggestedTitle(titleFa);

  // 1. Breadcrumbs (exclude root "دیجی‌کالا" or brand leaf if duplicated as category)
  const rawBreadcrumbs = asArray(product.breadcrumb ?? dataNode.breadcrumb);
  const brandObj = asRecord(product.brand);
  const categoryObj = asRecord(product.category);
  const brandTitleFa = normalizePersianText(asNonEmptyString(brandObj?.title_fa));
  const brandCodeLower = asNonEmptyString(brandObj?.code).toLowerCase();
  const categoryTitleFa = normalizePersianText(asNonEmptyString(categoryObj?.title_fa));

  const breadcrumbs: CrawledBreadcrumbNode[] = rawBreadcrumbs
    .map((rawNode) => {
      const b = asRecord(rawNode);
      const urlRec = asRecord(b?.url);
      return {
        id: b?.id as string | number | undefined,
        title: normalizePersianText(asNonEmptyString(b?.title)),
        uri: asNonEmptyString(urlRec?.uri) || undefined,
      };
    })
    .filter(
      (b) =>
        b.title &&
        !/^(دیجی‌?کالا|خانه|صفحه اصلی)$/i.test(b.title) &&
        !(
          categoryTitleFa &&
          brandCodeLower &&
          b.uri?.toLowerCase().includes(`/${brandCodeLower}/`)
        ),
    );

  // Ensure product.category.title_fa is represented as the leaf category if breadcrumbs were empty/filtered
  if (
    categoryTitleFa &&
    !breadcrumbs.some((b) => normalizeComparisonKey(b.title) === normalizeComparisonKey(categoryTitleFa))
  ) {
    breadcrumbs.push({
      id: categoryObj?.id as string | number | undefined,
      title: categoryTitleFa,
    });
  }

  // 2. Brand (canonicalize logo URL without query params)
  let brand: CrawledBrandInfo | null = null;
  if (brandObj && (brandObj.title_fa || brandObj.title_en)) {
    const bNameFa = normalizePersianText(
      asNonEmptyString(brandObj.title_fa) || asNonEmptyString(brandObj.title_en),
    );
    const bNameEn = asNonEmptyString(brandObj.title_en) || undefined;
    const bLogo = pickDigikalaImageUrl(brandObj.logo);
    const bDesc = stripHtmlToText(asNonEmptyString(brandObj.description));
    brand = {
      id: brandObj.id as string | number | undefined,
      nameFa: bNameFa || brandTitleFa,
      nameEn: bNameEn,
      code: asNonEmptyString(brandObj.code) || undefined,
      logoUrl: bLogo || undefined,
      description:
        bDesc && bDesc.length >= 10
          ? bDesc
          : `محصولات رسمی و اصلی برند ${bNameFa}${bNameEn ? ` (${bNameEn})` : ''} در فروشگاه`,
    };
  }

  // 3. Gallery Images (Main + Gallery list, deduplicated by canonical path without query params)
  const images: CrawledImageItem[] = [];
  const seenGalleryKeys = new Set<string>();

  const pushGalleryImage = (rawImg: unknown, isMain = false, caption?: string) => {
    const cleanUrl = pickDigikalaImageUrl(rawImg);
    if (!cleanUrl) return;
    const { dedupeKey } = canonicalizeImageUrl(cleanUrl);
    if (!dedupeKey || seenGalleryKeys.has(dedupeKey)) return;
    seenGalleryKeys.add(dedupeKey);
    images.push({
      id: `img-${images.length + 1}`,
      url: cleanUrl,
      thumbnailUrl: pickDigikalaThumbUrl(rawImg) || cleanUrl,
      isMain,
      caption,
      source: 'gallery',
    });
  };

  const productImages = asRecord(product.images);
  if (productImages?.main) {
    pushGalleryImage(productImages.main, true);
  }
  for (const item of asArray(productImages?.list)) {
    pushGalleryImage(item, images.length === 0);
  }

  // 4. Offers & Variants (Rial -> Toman, URL variant_id matching, SKU, Color/Size deduplication)
  const mergedVariantsById = new Map<string, LooseRecord>();
  const addRawVariant = (rawV: unknown, isDefault = false) => {
    const v = asRecord(rawV);
    if (!v) return;
    const key = v.id != null ? String(v.id) : `__idx_${mergedVariantsById.size}`;
    const prev = mergedVariantsById.get(key);
    mergedVariantsById.set(
      key,
      prev
        ? {
            ...prev,
            ...v,
            is_buy_box_winner: Boolean(prev.is_buy_box_winner || v.is_buy_box_winner || isDefault),
          }
        : {
            ...v,
            is_buy_box_winner: Boolean(v.is_buy_box_winner || isDefault),
          },
    );
  };

  addRawVariant(product.default_variant, true);
  for (const v of asArray(product.variants ?? dataNode.variants)) {
    addRawVariant(v, false);
  }

  const defaultVariantRec = asRecord(product.default_variant);
  const defaultVariantId = defaultVariantRec?.id != null ? String(defaultVariantRec.id) : undefined;

  const offers: CrawledVariantOffer[] = Array.from(mergedVariantsById.values()).map((v, idx) => {
    const priceRec = asRecord(v.price);
    const sellingIrr = parseNumericValue(
      priceRec?.selling_price ?? priceRec?.current_price ?? priceRec?.payable_price ?? v.selling_price ?? 0,
    );
    const rrpIrr = parseNumericValue(priceRec?.rrp_price ?? priceRec?.old_price ?? v.rrp_price ?? 0);

    const colorRec = asRecord(v.color);
    const sizeRec = asRecord(v.size);
    const warrantyRec = asRecord(v.warranty) ?? asRecord(v.guarantee);
    const sellerRec = asRecord(v.seller);
    const sellerRatingRec = asRecord(sellerRec?.rating);
    const sellerPropsRec = asRecord(sellerRec?.properties);

    const colorName = normalizePersianText(
      asNonEmptyString(colorRec?.title_fa ?? colorRec?.title),
    ) || undefined;
    const colorHex = colorRec
      ? resolveColorHex(colorName || '', asNonEmptyString(colorRec.hex_code ?? colorRec.hex) || undefined)
      : undefined;
    const sizeName = normalizePersianText(
      asNonEmptyString(sizeRec?.title_fa ?? sizeRec?.title),
    ) || undefined;
    const warrantyName = normalizePersianText(
      asNonEmptyString(warrantyRec?.title_fa ?? warrantyRec?.title),
    ) || undefined;
    const sellerName = normalizePersianText(
      asNonEmptyString(sellerRec?.title_fa ?? sellerRec?.title),
    ) || undefined;

    const variantId = String(v.id ?? v.variant_id ?? v.product_variant_id ?? idx + 1);
    const sku = extractVariantSku(v, product.id ?? source.externalProductId, variantId);
    const parts = [colorName, sizeName, warrantyName, sellerName].filter(Boolean);

    return {
      externalVariantId: variantId,
      sku,
      title: parts.join(' • ') || `پیشنهاد ${idx + 1}`,
      colorName,
      colorHex,
      sizeName,
      warrantyName,
      sellerName,
      sellerRating:
        typeof sellerRatingRec?.total_rate === 'number'
          ? Number((sellerRatingRec.total_rate / 20).toFixed(1))
          : undefined,
      isOfficialSeller: Boolean(sellerRec?.is_official || sellerPropsRec?.is_official),
      isBuyBoxWinner: Boolean(
        v.is_buy_box_winner || (defaultVariantId && variantId === defaultVariantId),
      ),
      sellingPriceIrr: sellingIrr > 0 ? sellingIrr : undefined,
      rrpPriceIrr: rrpIrr > 0 ? rrpIrr : undefined,
      sellingPriceIrt: irrToIrt(sellingIrr),
      rrpPriceIrt: rrpIrr > 0 ? irrToIrt(rrpIrr) : undefined,
      currency: 'IRT',
      sourceCurrency: 'IRR',
      discountPercent: typeof priceRec?.discount_percent === 'number' ? priceRec.discount_percent : undefined,
      orderLimit: typeof priceRec?.order_limit === 'number' ? priceRec.order_limit : undefined,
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

  // Build deduplicated customer-facing Variants (Color & Size) preserving SKU
  const variants: ProductVariant[] = [];

  const colorMap = new Map<
    string,
    { name: string; hex: string; minPriceIrt?: number; available: boolean; sku?: string }
  >();
  for (const rawColor of asArray(product.colors)) {
    const c = asRecord(rawColor);
    const cName = normalizePersianText(asNonEmptyString(c?.title_fa ?? c?.title));
    if (!cName) continue;
    const key = normalizeComparisonKey(cName);
    colorMap.set(key, {
      name: cName,
      hex: resolveColorHex(cName, asNonEmptyString(c?.hex_code ?? c?.hex) || undefined),
      available: false,
    });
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
    const isSelectedColor = selectedOffer?.externalVariantId === offer.externalVariantId;
    colorMap.set(key, {
      name: offer.colorName,
      hex: offer.colorHex || prev?.hex || resolveColorHex(offer.colorName),
      minPriceIrt: nextMinPrice,
      available: Boolean(prev?.available || offer.isAvailable),
      sku: isSelectedColor ? offer.sku : (prev?.sku || offer.sku),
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
      sku: c.sku,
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

  const sizeMap = new Map<
    string,
    { name: string; minPriceIrt?: number; available: boolean; sku?: string }
  >();
  for (const rawSize of asArray(product.sizes)) {
    const s = asRecord(rawSize);
    const sName = normalizePersianText(asNonEmptyString(s?.title_fa ?? s?.title));
    if (!sName) continue;
    sizeMap.set(normalizeComparisonKey(sName), { name: sName, available: false });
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
    const isSelectedSize = selectedOffer?.externalVariantId === offer.externalVariantId;
    sizeMap.set(key, {
      name: offer.sizeName,
      minPriceIrt: nextMinPrice,
      available: Boolean(prev?.available || offer.isAvailable),
      sku: isSelectedSize ? offer.sku : (prev?.sku || offer.sku),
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
      sku: s.sku,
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
  const reviewRec = asRecord(product.review);
  const keyAttrNames = new Set<string>();
  for (const rawKa of asArray(reviewRec?.attributes)) {
    const ka = asRecord(rawKa);
    const kaTitle = asNonEmptyString(ka?.title);
    if (kaTitle) keyAttrNames.add(normalizeComparisonKey(kaTitle));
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

  for (const rawGroup of asArray(product.specifications)) {
    const group = asRecord(rawGroup);
    if (!group) continue;
    const gTitle = asNonEmptyString(group.title) || undefined;
    for (const rawAttr of asArray(group.attributes)) {
      const attr = asRecord(rawAttr);
      if (!attr) continue;
      const vals = Array.isArray(attr.values)
        ? attr.values
        : attr.value != null
          ? [attr.value]
          : [];
      pushSpec(asNonEmptyString(attr.title), vals, gTitle);
    }
  }

  for (const rawAttr of asArray(reviewRec?.attributes)) {
    const attr = asRecord(rawAttr);
    if (!attr) continue;
    const vals = Array.isArray(attr.values)
      ? attr.values
      : attr.value != null
        ? [attr.value]
        : [];
    pushSpec(asNonEmptyString(attr.title), vals, 'ویژگی‌های کلیدی', true);
  }

  // 6. Extract Dimensions & Weight
  const dimensions = extractDimensionsAndWeight(specifications);

  // 7. Editorial Content Blocks, Review Images & Full Persian Descriptions
  const expertReviewsRec = asRecord(product.expert_reviews);
  const contentBlocks: ProductContentBlock[] = [];
  const reviewImages: CrawledImageItem[] = [];
  const seenReviewImgKeys = new Set<string>();
  const seenContentImgKeys = new Set<string>();

  const registerReviewImage = (
    rawImgOrUrl: unknown,
    caption?: string,
    emitBlock = true,
  ) => {
    const cleanUrl =
      typeof rawImgOrUrl === 'string'
        ? canonicalizeImageUrl(rawImgOrUrl).cleanUrl
        : pickDigikalaImageUrl(rawImgOrUrl);
    if (!cleanUrl) return;
    const { dedupeKey } = canonicalizeImageUrl(cleanUrl);
    if (!dedupeKey) return;

    if (!seenReviewImgKeys.has(dedupeKey)) {
      seenReviewImgKeys.add(dedupeKey);
      reviewImages.push({
        id: `rev-img-${reviewImages.length + 1}`,
        url: cleanUrl,
        thumbnailUrl:
          (typeof rawImgOrUrl === 'string' ? rawImgOrUrl : pickDigikalaThumbUrl(rawImgOrUrl)) ||
          cleanUrl,
        caption,
        source: 'review',
      });
    }

    if (emitBlock && !seenContentImgKeys.has(dedupeKey)) {
      seenContentImgKeys.add(dedupeKey);
      contentBlocks.push({
        id: `cb-img-${contentBlocks.length}`,
        type: 'image',
        image: cleanUrl,
        caption: caption || seoSuggestedTitleFa,
        sortOrder: contentBlocks.length,
      });
    }
  };

  const appendHtmlOrText = (
    rawHtml: string,
    defaultHeading: string | null,
    idPrefix: string,
    fallbackCaption: string,
  ): string => {
    const segments = extractHtmlBlocksAndImages(rawHtml);
    if (segments.length === 0) return '';

    const textParts: string[] = [];
    if (defaultHeading && segments.some((s) => s.type === 'paragraph' || s.type === 'heading')) {
      contentBlocks.push({
        id: `${idPrefix}-h-${contentBlocks.length}`,
        type: 'heading',
        text: defaultHeading,
        sortOrder: contentBlocks.length,
      });
    }
    for (const seg of segments) {
      if (seg.type === 'heading' && seg.text) {
        contentBlocks.push({
          id: `${idPrefix}-sh-${contentBlocks.length}`,
          type: 'heading',
          text: seg.text,
          sortOrder: contentBlocks.length,
        });
        textParts.push(seg.text);
      } else if (seg.type === 'paragraph' && seg.text) {
        contentBlocks.push({
          id: `${idPrefix}-p-${contentBlocks.length}`,
          type: 'paragraph',
          text: seg.text,
          sortOrder: contentBlocks.length,
        });
        textParts.push(seg.text);
      } else if (seg.type === 'image' && seg.imageUrl) {
        registerReviewImage(seg.rawImageUrl || seg.imageUrl, seg.caption || fallbackCaption, true);
      }
    }
    return textParts.join('\n\n');
  };

  const rawReviewDesc = asNonEmptyString(reviewRec?.description);
  const rawExpertDesc = asNonEmptyString(expertReviewsRec?.description);
  const reviewDesc = appendHtmlOrText(
    rawReviewDesc,
    `معرفی ${seoSuggestedTitleFa}`,
    'cb-intro',
    seoSuggestedTitleFa,
  );

  // Include expert_reviews.description even when review.description is present (unless identical)
  const expertPlainPreview = stripHtmlToText(rawExpertDesc);
  const isDuplicateExpertDesc =
    Boolean(expertPlainPreview) &&
    normalizeComparisonKey(expertPlainPreview) === normalizeComparisonKey(reviewDesc);

  let expertDesc = '';
  if (rawExpertDesc && !isDuplicateExpertDesc) {
    expertDesc = appendHtmlOrText(
      rawExpertDesc,
      `بررسی تخصصی ${seoSuggestedTitleFa}`,
      'cb-exp',
      `بررسی تخصصی ${seoSuggestedTitleFa}`,
    );
  } else if (rawExpertDesc) {
    // Still extract any images embedded in expert_reviews.description HTML
    for (const seg of extractHtmlBlocksAndImages(rawExpertDesc)) {
      if (seg.type === 'image' && seg.imageUrl) {
        registerReviewImage(seg.rawImageUrl || seg.imageUrl, seg.caption || seoSuggestedTitleFa, false);
      }
    }
  }

  // Extract expert_reviews.attributes (pros / cons / highlights)
  const extractedExpertAttrs = extractExpertReviewAttributes(expertReviewsRec, product);
  const prosText =
    extractedExpertAttrs.pros.length > 0
      ? extractedExpertAttrs.pros.map((p) => `• ${p}`).join('\n')
      : '';
  const consText =
    extractedExpertAttrs.cons.length > 0
      ? extractedExpertAttrs.cons.map((c) => `• ${c}`).join('\n')
      : '';

  if (prosText) {
    contentBlocks.push({
      id: `cb-pros-h-${contentBlocks.length}`,
      type: 'heading',
      text: 'نقاط قوت',
      sortOrder: contentBlocks.length,
    });
    contentBlocks.push({
      id: `cb-pros-p-${contentBlocks.length}`,
      type: 'paragraph',
      text: prosText,
      sortOrder: contentBlocks.length,
    });
  }
  if (consText) {
    contentBlocks.push({
      id: `cb-cons-h-${contentBlocks.length}`,
      type: 'heading',
      text: 'نقاط ضعف',
      sortOrder: contentBlocks.length,
    });
    contentBlocks.push({
      id: `cb-cons-p-${contentBlocks.length}`,
      type: 'paragraph',
      text: consText,
      sortOrder: contentBlocks.length,
    });
  }
  for (const grp of extractedExpertAttrs.otherGroups) {
    const grpText = grp.items.map((item) => `• ${item}`).join('\n');
    if (!grpText) continue;
    contentBlocks.push({
      id: `cb-expattr-h-${contentBlocks.length}`,
      type: 'heading',
      text: grp.title,
      sortOrder: contentBlocks.length,
    });
    contentBlocks.push({
      id: `cb-expattr-p-${contentBlocks.length}`,
      type: 'paragraph',
      text: grpText,
      sortOrder: contentBlocks.length,
    });
  }

  // Extract all expert_reviews.review_sections (text + images on section & subsections)
  const sectionTextSummaries: string[] = [];
  for (const rawSec of asArray(expertReviewsRec?.review_sections)) {
    const sec = asRecord(rawSec);
    if (!sec) continue;
    const secTitle = stripHtmlToText(asNonEmptyString(sec.title));
    if (secTitle) {
      contentBlocks.push({
        id: `cb-sec-h-${contentBlocks.length}`,
        type: 'heading',
        text: secTitle,
        sortOrder: contentBlocks.length,
      });
    }

    const directSecText = asNonEmptyString(sec.text ?? sec.description);
    if (directSecText) {
      const secTextOut = appendHtmlOrText(
        directSecText,
        null,
        'cb-sec-direct',
        secTitle || seoSuggestedTitleFa,
      );
      if (secTextOut) sectionTextSummaries.push(secTitle ? `${secTitle}: ${secTextOut}` : secTextOut);
    }

    if (sec.image) {
      registerReviewImage(sec.image, secTitle || seoSuggestedTitleFa, true);
    }
    for (const secImg of asArray(sec.images)) {
      registerReviewImage(secImg, secTitle || seoSuggestedTitleFa, true);
    }

    for (const rawSub of asArray(sec.sections)) {
      const sub = asRecord(rawSub);
      if (!sub) continue;
      const subTitle = stripHtmlToText(asNonEmptyString(sub.title));
      if (subTitle) {
        contentBlocks.push({
          id: `cb-sub-h-${contentBlocks.length}`,
          type: 'heading',
          text: subTitle,
          sortOrder: contentBlocks.length,
        });
      }
      const rawSubText = asNonEmptyString(sub.text ?? sub.description);
      if (rawSubText) {
        const subTextOut = appendHtmlOrText(
          rawSubText,
          null,
          'cb-sec',
          subTitle || secTitle || seoSuggestedTitleFa,
        );
        if (subTextOut) sectionTextSummaries.push(subTextOut);
      }
      if (sub.image) {
        registerReviewImage(sub.image, subTitle || secTitle || seoSuggestedTitleFa, true);
      }
      for (const subImg of asArray(sub.images)) {
        registerReviewImage(subImg, subTitle || secTitle || seoSuggestedTitleFa, true);
      }
    }
  }

  // Synthesize rich SEO description if review text is absent
  const keySpecsSummary = specifications
    .filter((s) => s.isKeySpec && !s.isDimensionOrWeight)
    .slice(0, 6)
    .map((s) => `${s.normalizedKey}: ${s.joinedValue}`)
    .join(' | ');

  const prosConsSectionParts = [
    prosText ? `نقاط قوت:\n${prosText}` : '',
    consText ? `نقاط ضعف:\n${consText}` : '',
    ...extractedExpertAttrs.otherGroups.map(
      (g) => `${g.title}:\n${g.items.map((item) => `• ${item}`).join('\n')}`,
    ),
  ].filter(Boolean);

  const combinedFullDescriptionParts = [
    reviewDesc,
    expertDesc,
    ...prosConsSectionParts,
  ].filter(Boolean);

  if (combinedFullDescriptionParts.length === 0 && sectionTextSummaries.length > 0) {
    combinedFullDescriptionParts.push(sectionTextSummaries.join('\n\n'));
  }

  const shortDescription =
    reviewDesc ||
    expertDesc ||
    prosConsSectionParts.join('\n\n') ||
    [
      seoSuggestedTitleFa,
      titleEn ? `(${titleEn})` : '',
      brand?.nameFa ? `محصولی از برند ${brand.nameFa}` : '',
      categoryTitleFa ? `در دسته‌بندی ${categoryTitleFa}` : '',
      keySpecsSummary ? `— مشخصات شاخص: ${keySpecsSummary}` : '',
    ]
      .filter(Boolean)
      .join(' ');

  const fullDescription =
    combinedFullDescriptionParts.length > 0
      ? combinedFullDescriptionParts.join('\n\n')
      : shortDescription;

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
    fullDescription,
    suggestedTags,
    breadcrumbs,
    brand,
    images,
    reviewImages,
    contentBlocks,
    dimensions,
    variants,
    offers,
    selectedOffer,
    referencePriceIrt: basePriceIrt,
    referenceRrpIrt,
    referenceCurrency: 'IRT',
    specifications,
    sellerReference: selectedOffer
      ? {
          name: selectedOffer.sellerName,
          rating: selectedOffer.sellerRating,
          warranty: selectedOffer.warrantyName,
          isOfficial: selectedOffer.isOfficialSeller,
          sku: selectedOffer.sku,
          colorName: selectedOffer.colorName,
          colorHex: selectedOffer.colorHex,
          variantId: selectedOffer.externalVariantId,
        }
      : undefined,
    marketableStatus,
    warnings,
    fetchedVia,
  };
}

/**
 * Parses generic e-commerce HTML, Next.js `__NEXT_DATA__`, or Schema.org `Product` JSON-LD / OpenGraph metadata
 * (supports Digikala HTML fallback, Torob, Basalam, Tecnolife, WooCommerce, Shopify, and custom storefronts).
 */
export function parseGenericHtmlOrJsonLd(
  rawContent: string,
  source: ParsedSourceUrl,
  fetchedVia: ImportFetchTransport,
): CrawledProductPayload {
  const trimmed = rawContent.trim();

  // If rawContent is JSON, check if it's Digikala v2 / __NEXT_DATA__ JSON or a JSON-LD Product object
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(trimmed);
    } catch {
      throw new Error('متن JSON واردشده معتبر نیست.');
    }

    if (extractDigikalaProductNode(parsedJson, source.externalProductId)) {
      return parseDigikalaV2Payload(parsedJson, source, fetchedVia);
    }

    const ldNodes: LooseRecord[] = [];
    if (Array.isArray(parsedJson)) {
      for (const n of parsedJson) {
        const rec = asRecord(n);
        if (rec) ldNodes.push(rec);
      }
    } else {
      const rec = asRecord(parsedJson);
      if (rec && Array.isArray(rec['@graph'])) {
        for (const g of rec['@graph']) {
          const gr = asRecord(g);
          if (gr) ldNodes.push(gr);
        }
      } else if (rec) {
        ldNodes.push(rec);
      }
    }

    return buildPayloadFromJsonLdNodes(ldNodes, '', source, fetchedVia);
  }

  // First check HTML for Next.js __NEXT_DATA__ containing Digikala product state
  const nextDataJson = extractNextDataJsonFromHtml(trimmed);
  if (nextDataJson && extractDigikalaProductNode(nextDataJson, source.externalProductId)) {
    return parseDigikalaV2Payload(nextDataJson, source, fetchedVia);
  }

  // Fallback to all <script type="application/ld+json"> blocks and OpenGraph tags from HTML
  const ldJsonNodes = extractJsonLdNodesFromHtml(trimmed);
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
    asNonEmptyString(productNode?.name) ||
    ogTitle ||
    (htmlTitle ? stripHtmlToText(htmlTitle) : '');

  if (!rawTitle) {
    throw new Error('اطلاعات ساخت‌یافته محصول در این صفحه یافت نشد.');
  }

  const titleFa = normalizePersianText(rawTitle);
  const seoSuggestedTitleFa = buildSeoSuggestedTitle(titleFa);
  const rawDesc =
    stripHtmlToText(asNonEmptyString(productNode?.description)) ||
    readMetaTag(html, 'og:description') ||
    readMetaTag(html, 'description') ||
    seoSuggestedTitleFa;

  // Breadcrumbs
  const breadcrumbs: CrawledBreadcrumbNode[] = [];
  for (const rawEl of asArray(breadcrumbNode?.itemListElement)) {
    const el = asRecord(rawEl);
    const itemRec = asRecord(el?.item);
    const name = normalizePersianText(asNonEmptyString(el?.name ?? itemRec?.name));
    if (name && !/^(خانه|صفحه اصلی|home)$/i.test(name) && name !== titleFa) {
      breadcrumbs.push({
        title: name,
        uri: asNonEmptyString(itemRec?.['@id'] ?? el?.item) || undefined,
      });
    }
  }
  if (breadcrumbs.length === 0 && typeof productNode?.category === 'string') {
    for (const part of productNode.category.split(/[>/›»]/)) {
      const clean = normalizePersianText(part);
      if (clean) breadcrumbs.push({ title: clean });
    }
  }

  // Brand (canonicalize logo URL without query params)
  let brand: CrawledBrandInfo | null = null;
  const brandNodeRec = asRecord(productNode?.brand);
  const rawBrandName =
    typeof productNode?.brand === 'string'
      ? productNode.brand
      : asNonEmptyString(brandNodeRec?.name) || readMetaTag(html, 'product:brand');
  if (rawBrandName) {
    const bName = normalizePersianText(rawBrandName);
    const rawBrandLogo = brandNodeRec ? pickDigikalaImageUrl(brandNodeRec.logo) : '';
    brand = {
      nameFa: bName,
      logoUrl: rawBrandLogo || undefined,
      description: `محصولات برند ${bName} در فروشگاه`,
    };
  }

  // Images (canonicalize and deduplicate by canonical path without query params)
  const images: CrawledImageItem[] = [];
  const rawImages: string[] = [];
  if (Array.isArray(productNode?.image)) {
    for (const img of productNode.image) {
      const u = extractFirstImageUrlString(img);
      if (u) rawImages.push(u);
    }
  } else if (productNode?.image) {
    const u = extractFirstImageUrlString(productNode.image);
    if (u) rawImages.push(u);
  }
  const ogImg = readMetaTag(html, 'og:image');
  if (ogImg) rawImages.push(ogImg);

  const seenImg = new Set<string>();
  for (const u of rawImages) {
    const { cleanUrl, dedupeKey } = canonicalizeImageUrl(u);
    if (!cleanUrl || !dedupeKey || seenImg.has(dedupeKey)) continue;
    seenImg.add(dedupeKey);
    images.push({
      id: `img-${images.length + 1}`,
      url: cleanUrl,
      thumbnailUrl: u.trim() || cleanUrl,
      isMain: images.length === 0,
      source: 'gallery',
    });
  }

  // Offers & Price (IRR -> IRT normalized)
  const offersContainer = asRecord(productNode?.offers);
  const rawOffers = Array.isArray(productNode?.offers)
    ? productNode.offers
    : Array.isArray(offersContainer?.offers)
      ? offersContainer.offers
      : offersContainer
        ? [offersContainer]
        : [];

  const metaPrice = readMetaTag(html, 'product:price:amount') || readMetaTag(html, 'og:price:amount');
  const metaCurrency = (
    readMetaTag(html, 'product:price:currency') ||
    readMetaTag(html, 'og:price:currency') ||
    'IRR'
  ).toUpperCase();

  const isIrrCurrency = (curr: string) => /^(IRR|RIAL|ریال)$/i.test(curr.trim());

  const offers: CrawledVariantOffer[] = rawOffers.map((rawO, idx) => {
    const o = asRecord(rawO) ?? {};
    const rawNum = parseNumericValue(o.price ?? o.lowPrice ?? 0);
    const curr = String(o.priceCurrency ?? metaCurrency ?? 'IRR').toUpperCase();
    const irrSource = isIrrCurrency(curr);
    const priceIrt = irrSource ? irrToIrt(rawNum) : Math.round(rawNum);
    const avail = !/OutOfStock|Discontinued/i.test(String(o.availability || ''));
    const sku = asNonEmptyString(o.sku) || undefined;
    const sellerRec = asRecord(o.seller);
    return {
      externalVariantId: sku || String(idx + 1),
      sku,
      title: normalizePersianText(asNonEmptyString(o.name) || `پیشنهاد ${idx + 1}`),
      sellerName: asNonEmptyString(sellerRec?.name)
        ? normalizePersianText(asNonEmptyString(sellerRec?.name))
        : undefined,
      sellingPriceIrr: irrSource ? rawNum : priceIrt * 10,
      sellingPriceIrt: priceIrt,
      currency: 'IRT',
      sourceCurrency: curr,
      isBuyBoxWinner: idx === 0,
      isAvailable: avail && priceIrt > 0,
    };
  });

  if (offers.length === 0 && metaPrice) {
    const rawNum = parseNumericValue(metaPrice);
    if (Number.isFinite(rawNum) && rawNum > 0) {
      const irrSource = isIrrCurrency(metaCurrency);
      const priceIrt = irrSource ? irrToIrt(rawNum) : Math.round(rawNum);
      offers.push({
        externalVariantId: '1',
        title: 'قیمت صفحه محصول',
        sellingPriceIrr: irrSource ? rawNum : priceIrt * 10,
        sellingPriceIrt: priceIrt,
        currency: 'IRT',
        sourceCurrency: metaCurrency,
        isBuyBoxWinner: true,
        isAvailable: true,
      });
    }
  }

  const selectedOffer =
    (source.externalVariantId
      ? offers.find((o) => o.externalVariantId === source.externalVariantId)
      : undefined) ||
    offers.find((o) => o.isAvailable) ||
    offers[0] ||
    null;

  // Specifications from schema.org `additionalProperty`
  const specifications: CrawledSpecAttribute[] = [];
  const usedCodes = new Set<string>();
  for (const rawProp of asArray(productNode?.additionalProperty)) {
    const prop = asRecord(rawProp);
    if (!prop) continue;
    const k = normalizePersianText(asNonEmptyString(prop.name));
    const v = prop.value != null ? String(prop.value) : '';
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
    titleEn: asNonEmptyString(productNode?.mpn) || undefined,
    seoSuggestedTitleFa,
    shortDescription: rawDesc.length >= 5 ? rawDesc : `${seoSuggestedTitleFa} - محصول اصلی`,
    fullDescription: rawDesc,
    suggestedTags: buildSuggestedSeoTags(breadcrumbs, brand, specifications),
    breadcrumbs,
    brand,
    images,
    reviewImages: [],
    contentBlocks,
    dimensions,
    variants: [],
    offers,
    selectedOffer,
    referencePriceIrt: selectedOffer?.sellingPriceIrt ?? 0,
    referenceRrpIrt: selectedOffer?.rrpPriceIrt,
    referenceCurrency: 'IRT',
    specifications,
    sellerReference: selectedOffer
      ? {
          name: selectedOffer.sellerName,
          sku: selectedOffer.sku,
          variantId: selectedOffer.externalVariantId,
        }
      : undefined,
    marketableStatus: selectedOffer?.isAvailable ? 'available' : 'unavailable',
    warnings: [],
    fetchedVia,
  };
}
