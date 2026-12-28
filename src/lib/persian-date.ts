// @ts-nocheck
import jalaali from "jalaali-js";

const persianMonthNames = [
  "فروردین", "اردیبهشت", "خرداد",
  "تیر", "مرداد", "شهریور",
  "مهر", "آبان", "آذر",
  "دی", "بهمن", "اسفند",
];

const persianWeekDays = ["ش", "ی", "د", "س", "چ", "پ", "ج"];
const persianWeekDaysFull = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];

export interface JalaaliDate {
  jy: number;
  jm: number;
  jd: number;
}

/** Convert a JS Date to Jalaali */
export function toJalaali(date: Date): JalaaliDate {
  return jalaali.toJalaali(date);
}

/** Convert Jalaali to JS Date */
export function toGregorian(jy: number, jm: number, jd: number): Date {
  const { gy, gm, gd } = jalaali.toGregorian(jy, jm, jd);
  return new Date(gy, gm - 1, gd);
}

/** Get month name */
export function getPersianMonthName(month: number): string {
  return persianMonthNames[month - 1] || "";
}

/** Get all month names */
export function getPersianMonthNames(): string[] {
  return persianMonthNames;
}

/** Get weekday headers */
export function getPersianWeekDays(): string[] {
  return persianWeekDays;
}

/** Get number of days in a Jalaali month */
export function getJalaaliMonthDays(jy: number, jm: number): number {
  return jalaali.jalaaliMonthLength(jy, jm);
}

/** Format a Date to Persian string like "۲۵ دی ۱۴۰۳" */
export function formatPersianDate(date: Date | string | undefined | null): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "";
  const { jy, jm, jd } = toJalaali(d);
  return `${toPersianDigits(jd)} ${getPersianMonthName(jm)} ${toPersianDigits(jy)}`;
}

/** Format a Date to Persian short string like "۱۴۰۳/۱۰/۲۵" */
export function formatPersianDateShort(date: Date | string | undefined | null): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "";
  const { jy, jm, jd } = toJalaali(d);
  return `${toPersianDigits(jy)}/${toPersianDigits(String(jm).padStart(2, "0"))}/${toPersianDigits(String(jd).padStart(2, "0"))}`;
}

/**
 * Safely formats order dates (YYYY-MM-DD local calendar or ISO timestamps) to
 * Persian Jalali (e.g. "۱۴۰۵/۱۰/۰۷"), returning "—" when empty or invalid.
 */
export function formatOrderPersianDate(
  raw?: string | Date | null,
  options?: { includeTime?: boolean },
): string {
  if (raw === null || raw === undefined || raw === "") return "—";

  let date: Date;
  let hasTime = false;

  if (raw instanceof Date) {
    if (isNaN(raw.getTime()) || raw.getFullYear() < 1900) return "—";
    date = raw;
    hasTime = true;
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return "—";

    const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnlyMatch) {
      const y = Number(dateOnlyMatch[1]);
      const m = Number(dateOnlyMatch[2]);
      const d = Number(dateOnlyMatch[3]);
      if (y < 1900 || m < 1 || m > 12 || d < 1 || d > 31) return "—";
      const localDate = new Date(y, m - 1, d);
      if (
        isNaN(localDate.getTime()) ||
        localDate.getFullYear() !== y ||
        localDate.getMonth() !== m - 1 ||
        localDate.getDate() !== d
      ) {
        return "—";
      }
      date = localDate;
      hasTime = false;
    } else {
      const parsed = new Date(trimmed);
      if (isNaN(parsed.getTime()) || parsed.getFullYear() < 1900) return "—";
      date = parsed;
      hasTime = /[T\s]\d{1,2}:\d{2}/.test(trimmed);
    }
  } else {
    return "—";
  }

  const jalaliDate = formatPersianDateShort(date);
  if (!jalaliDate) return "—";

  if (options?.includeTime && hasTime) {
    const time = date.toLocaleTimeString("fa-IR", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    return `${jalaliDate} - ${time}`;
  }

  return jalaliDate;
}

/** Convert digits to Persian/Farsi numerals */
export function toPersianDigits(num: number | string): string {
  const persianDigits = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
  return String(num).replace(/\d/g, (d) => persianDigits[parseInt(d)]);
}

/**
 * Get the day-of-week index (0=Saturday..6=Friday) for a Jalaali date.
 * JS Date.getDay() returns 0=Sunday..6=Saturday
 */
export function getJalaaliDayOfWeek(jy: number, jm: number, jd: number): number {
  const gDate = toGregorian(jy, jm, jd);
  const dow = gDate.getDay(); // 0=Sun
  // Convert to 0=Sat: Sat=0, Sun=1, Mon=2, ...
  return (dow + 1) % 7;
}

/** Build a month grid for Jalaali calendar */
export function buildMonthGrid(jy: number, jm: number): (number | null)[][] {
  const daysInMonth = getJalaaliMonthDays(jy, jm);
  const firstDayOfWeek = getJalaaliDayOfWeek(jy, jm, 1);

  const weeks: (number | null)[][] = [];
  let currentWeek: (number | null)[] = [];

  // Fill empty days before first day
  for (let i = 0; i < firstDayOfWeek; i++) {
    currentWeek.push(null);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    currentWeek.push(day);
    if (currentWeek.length === 7) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
  }

  // Fill remaining days
  if (currentWeek.length > 0) {
    while (currentWeek.length < 7) {
      currentWeek.push(null);
    }
    weeks.push(currentWeek);
  }

  return weeks;
}
