import { z } from 'zod';
import { formatPersianNumber, toEnglishDigits } from '@/lib/format';

export const WARRANTY_DURATION_PRESETS: ReadonlyArray<{
  label: string;
  months: number | null;
}> = [
  { label: 'بدون گارانتی', months: null },
  { label: '۶ ماه', months: 6 },
  { label: '۱۲ ماه', months: 12 },
  { label: '۱۸ ماه', months: 18 },
  { label: '۲۴ ماه', months: 24 },
  { label: '۳۶ ماه', months: 36 },
];

export const warrantyDurationMonthsSchema = z.preprocess(
  (val) => {
    if (val === '' || val === null || val === undefined) return null;
    if (typeof val === 'number') return Number.isFinite(val) ? val : null;
    if (typeof val === 'string') {
      const normalized = toEnglishDigits(val).trim();
      if (!normalized) return null;
      const num = Number(normalized);
      return Number.isFinite(num) ? num : val;
    }
    return val;
  },
  z
    .number({ message: 'مدت گارانتی باید یک عدد معتبر باشد.' })
    .int({ message: 'مدت گارانتی باید عدد صحیح (بر حسب ماه) باشد.' })
    .nonnegative({ message: 'مدت گارانتی نمی‌تواند منفی باشد.' })
    .nullable()
    .optional(),
);

export interface ParsedWarrantyInfo {
  warrantyName: string | null;
  warrantyDurationMonths: number | null;
}

const NO_WARRANTY_PATTERN = /^(ندارد|بدون\s*گارانتی|فاقد\s*گارانتی|-|—)$/i;

/**
 * Extracts a normalized warranty title and duration in months from Digikala or
 * free-form warranty strings (e.g. "گارانتی ۱۸ ماهه هما تلکام" -> months: 18).
 */
export function parseWarrantyInfo(raw?: string | null): ParsedWarrantyInfo {
  if (!raw || typeof raw !== 'string') {
    return { warrantyName: null, warrantyDurationMonths: null };
  }
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned || NO_WARRANTY_PATTERN.test(cleaned)) {
    return { warrantyName: null, warrantyDurationMonths: null };
  }

  const ascii = toEnglishDigits(cleaned);
  let months: number | null = null;

  const monthMatch = ascii.match(/(\d+)\s*(?:ماهه?|month(?:s)?|\bmo\b)/i);
  if (monthMatch) {
    const parsed = parseInt(monthMatch[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      months = parsed;
    }
  } else {
    const yearMatch = ascii.match(/(\d+)\s*(?:ساله?|year(?:s)?|\byr\b)/i);
    if (yearMatch) {
      const years = parseInt(yearMatch[1], 10);
      if (Number.isFinite(years) && years > 0) {
        months = years * 12;
      }
    }
  }

  return {
    warrantyName: cleaned,
    warrantyDurationMonths: months,
  };
}

/**
 * Builds a concise Persian display label for warranty name and duration.
 */
export function formatWarrantyLabel(
  warrantyName?: string | null,
  warrantyDurationMonths?: number | null,
): string | null {
  const name = typeof warrantyName === 'string' ? warrantyName.trim() : '';
  const months =
    typeof warrantyDurationMonths === 'number' &&
    Number.isFinite(warrantyDurationMonths) &&
    warrantyDurationMonths > 0
      ? Math.trunc(warrantyDurationMonths)
      : null;

  if (!name && months == null) return null;
  if (name && months == null) return name;
  if (!name && months != null) return `گارانتی ${formatPersianNumber(months)} ماهه`;

  const asciiName = toEnglishDigits(name);
  if (new RegExp(`(?:^|\\D)${months}\\s*ماهه?`).test(asciiName)) {
    return name;
  }
  return `${name} (${formatPersianNumber(months!)} ماه)`;
}
