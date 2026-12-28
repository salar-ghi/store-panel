// Token lifecycle helpers — 3 hour fallback validity when JWT has no exp claim
export const TOKEN_TTL_MS = 3 * 60 * 60 * 1000;
const TOKEN_KEY = 'auth-token';
const EXPIRY_KEY = 'auth-token-expiry';
const REFRESH_TOKEN_KEY = 'auth-refresh-token';

function isNonEmptyToken(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed !== 'undefined' && trimmed !== 'null';
}

/**
 * Safely decode the JSON payload of a standard 3-part JWT.
 */
export function parseJwtPayload(token: string): Record<string, unknown> | null {
  try {
    if (!isNonEmptyToken(token)) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const jsonPayload = decodeURIComponent(
      atob(padded)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join(''),
    );
    const parsed = JSON.parse(jsonPayload);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Safely extract expiry timestamp (in milliseconds) from a JWT token's 'exp' claim.
 * Returns null if token is malformed, not a JWT, or missing the exp claim.
 */
export function parseJwtExpiry(token: string): number | null {
  const parsed = parseJwtPayload(token);
  if (parsed && typeof parsed.exp === 'number') {
    return parsed.exp * 1000;
  }
  return null;
}

/**
 * Extracts role names from ASP.NET Core / standard JWT role claims.
 */
export function parseJwtRoles(token: string): string[] {
  const parsed = parseJwtPayload(token);
  if (!parsed) return [];
  const raw =
    parsed['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'] ??
    parsed.role ??
    parsed.roles;
  if (Array.isArray(raw)) {
    return raw.filter((r): r is string => typeof r === 'string' && r.trim().length > 0);
  }
  if (typeof raw === 'string' && raw.trim()) {
    return [raw.trim()];
  }
  return [];
}

/**
 * Extracts granular permission strings from JWT claims if issued by the backend.
 */
export function parseJwtPermissions(token: string): string[] {
  const parsed = parseJwtPayload(token);
  if (!parsed) return [];
  const raw =
    parsed.permissions ??
    parsed.permission ??
    parsed.perms ??
    parsed.perm;
  if (Array.isArray(raw)) {
    return [...new Set(raw.filter((p): p is string => typeof p === 'string' && p.trim().length > 0).map((p) => p.trim()))];
  }
  if (typeof raw === 'string' && raw.trim()) {
    return [...new Set(raw.split(/[\s,]+/).map((p) => p.trim()).filter(Boolean))];
  }
  return [];
}

export interface JwtIdentityClaims {
  id?: string;
  username?: string;
  email?: string;
  phoneNumber?: string;
  isAdmin?: boolean;
}

/**
 * Extracts standard ASP.NET Core / OIDC user identity claims from a JWT payload.
 */
export function parseJwtIdentity(token: string): JwtIdentityClaims {
  const parsed = parseJwtPayload(token);
  if (!parsed) return {};
  const str = (val: unknown): string | undefined =>
    typeof val === 'string' && val.trim() ? val.trim() : undefined;

  const id =
    str(parsed.sub) ??
    str(parsed['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier']) ??
    str(parsed.nameid) ??
    str(parsed.uid);

  const username =
    str(parsed.username) ??
    str(parsed.unique_name) ??
    str(parsed.preferred_username) ??
    str(parsed['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name']) ??
    str(parsed.name);

  const email =
    str(parsed.email) ??
    str(parsed['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress']);

  const phoneNumber =
    str(parsed.phoneNumber) ??
    str(parsed.phone_number) ??
    str(parsed.mobile) ??
    str(parsed['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/mobilephone']);

  const rawIsAdmin = parsed.isAdmin ?? parsed.is_admin ?? parsed.IsAdmin;
  const isAdmin =
    typeof rawIsAdmin === 'boolean'
      ? rawIsAdmin
      : typeof rawIsAdmin === 'string'
      ? rawIsAdmin.toLowerCase() === 'true'
      : undefined;

  return { id, username, email, phoneNumber, isAdmin };
}

function getStorage(): Storage | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  if (typeof globalThis !== 'undefined' && (globalThis as { localStorage?: Storage }).localStorage) {
    return (globalThis as { localStorage: Storage }).localStorage;
  }
  return null;
}

export function setToken(token: string, ttlMs: number = TOKEN_TTL_MS) {
  if (!isNonEmptyToken(token)) {
    clearToken();
    return;
  }
  const storage = getStorage();
  const trimmed = token.trim();
  const jwtExpiry = parseJwtExpiry(trimmed);
  const expiry = jwtExpiry ?? Date.now() + ttlMs;
  if (storage) {
    storage.setItem(TOKEN_KEY, trimmed);
    storage.setItem(EXPIRY_KEY, String(expiry));
  }
}

export function getToken(): string | null {
  const storage = getStorage();
  if (!storage) return null;
  const raw = storage.getItem(TOKEN_KEY);
  if (!isNonEmptyToken(raw)) {
    if (raw !== null) {
      storage.removeItem(TOKEN_KEY);
      storage.removeItem(EXPIRY_KEY);
    }
    return null;
  }
  return raw.trim();
}

export function setRefreshToken(refreshToken?: string | null) {
  const storage = getStorage();
  if (!storage) return;
  if (!isNonEmptyToken(refreshToken)) {
    storage.removeItem(REFRESH_TOKEN_KEY);
    return;
  }
  storage.setItem(REFRESH_TOKEN_KEY, refreshToken.trim());
}

export function getRefreshToken(): string | null {
  const storage = getStorage();
  if (!storage) return null;
  const raw = storage.getItem(REFRESH_TOKEN_KEY);
  if (!isNonEmptyToken(raw)) {
    if (raw !== null) storage.removeItem(REFRESH_TOKEN_KEY);
    return null;
  }
  return raw.trim();
}

export function getTokenExpiry(): number | null {
  const storage = getStorage();
  if (!storage) return null;
  const raw = storage.getItem(EXPIRY_KEY);
  if (!raw) {
    const token = getToken();
    if (token) {
      const exp = parseJwtExpiry(token);
      if (exp) {
        storage.setItem(EXPIRY_KEY, String(exp));
        return exp;
      }
    }
    return null;
  }
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function isTokenValid(): boolean {
  const token = getToken();
  if (!token) return false;
  const expiry = getTokenExpiry();
  if (!expiry) return false;
  return Date.now() < expiry;
}

export function clearToken() {
  const storage = getStorage();
  if (storage) {
    storage.removeItem(TOKEN_KEY);
    storage.removeItem(EXPIRY_KEY);
    storage.removeItem(REFRESH_TOKEN_KEY);
  }
}

export function msUntilExpiry(): number {
  const expiry = getTokenExpiry();
  if (!expiry) return 0;
  return Math.max(0, expiry - Date.now());
}
