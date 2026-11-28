/**
 * Validation and resolution helpers for banner destination links.
 * Supports relative storefront paths (e.g. /category/perfume, /product/42)
 * for instant SPA navigation alongside canonical https://bazarazad.shop/... URLs.
 */

const DEFAULT_STOREFRONT_URL = 'https://bazarazad.shop';

export const STOREFRONT_BASE_URL = (
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_STOREFRONT_URL ||
  DEFAULT_STOREFRONT_URL
).replace(/\/+$/, '');

function hasControlOrWhitespaceChar(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return true;
  }
  return /\s/.test(str);
}

/**
 * Returns true if the input is an empty string, a safe relative storefront path
 * starting with a single "/" (not protocol-relative "//"), or a valid http/https URL.
 */
export function isValidBannerLink(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;

  // Reject whitespace or control characters anywhere in the link
  if (hasControlOrWhitespaceChar(trimmed)) {
    return false;
  }

  // Relative storefront route (e.g. "/", "/category/perfume", "/product/42?ref=home")
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !trimmed.includes('\\');
  }

  // Canonical / external absolute URL (http or https only)
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Trims a banner link and converts empty/whitespace strings to undefined.
 */
export function normalizeBannerLink(value?: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Resolves a banner link for opening in a new browser tab from the admin panel.
 * Relative paths are resolved against the storefront origin instead of the admin origin.
 */
export function resolveBannerPreviewHref(link: string): string {
  const trimmed = link.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return `${STOREFRONT_BASE_URL}${trimmed}`;
  }
  return trimmed;
}
