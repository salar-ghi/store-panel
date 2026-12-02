import { describe, it, expect, vi, beforeEach } from 'bun:test';
import apiClient from '@/lib/api-client';
import { FinanceService } from '@/services/finance-service';
import { unwrapAuthPayload } from '@/store/auth-store';
import {
  allCatalogPermissionKeys,
  adminPermissionPayload,
  permissionLabel,
} from '@/lib/access';
import {
  setToken,
  getToken,
  setRefreshToken,
  getRefreshToken,
  clearToken,
  isTokenValid,
  parseJwtExpiry,
  parseJwtRoles,
  getTokenExpiry,
  msUntilExpiry,
} from '@/lib/token';

describe('Auth Lifecycle, ApiResponse Envelope, and Access Catalog', () => {
  const mockStorage: Record<string, string> = {};

  beforeEach(() => {
    vi.restoreAllMocks();
    for (const key of Object.keys(mockStorage)) {
      delete mockStorage[key];
    }
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      get length() {
        return Object.keys(mockStorage).length;
      },
      key: (index: number) => Object.keys(mockStorage)[index] ?? null,
      getItem: (k: string) => mockStorage[k] ?? null,
      setItem: (k: string, v: string) => {
        mockStorage[k] = String(v);
      },
      removeItem: (k: string) => {
        delete mockStorage[k];
      },
      clear: () => {
        for (const k of Object.keys(mockStorage)) delete mockStorage[k];
      },
    };
    clearToken();
  });

  describe('Route Casing', () => {
    it('uses lowercase /api/finance endpoints in FinanceService', async () => {
      let requestedUrl = '';
      vi.spyOn(apiClient, 'get').mockImplementationOnce(async (url: string) => {
        requestedUrl = url;
        return { data: [] };
      });

      await FinanceService.getBranches();
      expect(requestedUrl).toBe('/api/finance/branches');
      expect(requestedUrl.includes('/api/Finance')).toBe(false);
    });

    it('uses lowercase /api/finance for summary and cashflow', async () => {
      let summaryUrl = '';
      vi.spyOn(apiClient, 'get').mockImplementationOnce(async (url: string) => {
        summaryUrl = url;
        return { data: {} };
      });

      await FinanceService.getSummary();
      expect(summaryUrl).toBe('/api/finance/summary');
    });
  });

  describe('apiClient Configuration & RetailEcommerce ApiResponse Unwrap', () => {
    it('has withCredentials enabled for HttpOnly cookie support', () => {
      expect(apiClient.defaults.withCredentials).toBe(true);
    });

    it('unwraps RetailEcommerce ApiResponse<object> login payload ({ success, data: { token, refreshToken, user } })', () => {
      const wrapped = {
        success: true,
        message: 'Login completed successfully.',
        data: {
          token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIiwiZXhwIjo0MTAyNDQ0ODAwfQ.sig',
          refreshToken: 'refresh-xyz',
          user: {
            id: '1',
            username: '09120000000',
            phoneNumber: '09120000000',
            roles: ['Admin', 'Manager'],
          },
        },
      };

      const payload = unwrapAuthPayload(wrapped);
      expect(payload.token).toContain('eyJhbGci');
      expect(payload.refreshToken).toBe('refresh-xyz');
      expect(payload.user?.roles).toEqual(['Admin', 'Manager']);
    });
  });

  describe('Token Helpers, Poison-Guard, and JWT Claim Parsing', () => {
    function createMockJwt(expSeconds: number, extraClaims: Record<string, unknown> = {}): string {
      const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
      const payload = btoa(
        JSON.stringify({ sub: '12345', exp: expSeconds, username: 'admin', ...extraClaims }),
      );
      const signature = 'mockSignature';
      return `${header}.${payload}.${signature}`;
    }

    it('extracts exp claim in milliseconds correctly from JWT', () => {
      const expSec = Math.floor(Date.now() / 1000) + 3600;
      const token = createMockJwt(expSec);

      const expMs = parseJwtExpiry(token);
      expect(expMs).toBe(expSec * 1000);
    });

    it('extracts ASP.NET Core ClaimTypes.Role from JWT payload', () => {
      const expSec = Math.floor(Date.now() / 1000) + 3600;
      const token = createMockJwt(expSec, {
        'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': ['Admin', 'Manager'],
      });
      expect(parseJwtRoles(token)).toEqual(['Admin', 'Manager']);
    });

    it('never stores poisoned "undefined" or "null" strings as auth tokens', () => {
      setToken('undefined');
      expect(getToken()).toBeNull();
      expect(isTokenValid()).toBe(false);

      mockStorage['auth-token'] = 'undefined';
      mockStorage['auth-token-expiry'] = String(Date.now() + 60_000);
      expect(getToken()).toBeNull();
      expect(isTokenValid()).toBe(false);
    });

    it('stores and clears refreshToken alongside access token', () => {
      const expSec = Math.floor(Date.now() / 1000) + 1200;
      setToken(createMockJwt(expSec));
      setRefreshToken('rt-abc-123');

      expect(getRefreshToken()).toBe('rt-abc-123');
      clearToken();
      expect(getToken()).toBeNull();
      expect(getRefreshToken()).toBeNull();
    });

    it('returns null for non-JWT or invalid format tokens', () => {
      expect(parseJwtExpiry('dev-token')).toBeNull();
      expect(parseJwtExpiry('not.a.valid.jwt.string')).toBeNull();
    });

    it('sets authoritative expiry from JWT exp claim', () => {
      const expSec = Math.floor(Date.now() / 1000) + 1200;
      const token = createMockJwt(expSec);

      setToken(token);
      expect(getToken()).toBe(token);
      expect(getTokenExpiry()).toBe(expSec * 1000);
      expect(isTokenValid()).toBe(true);
      expect(msUntilExpiry()).toBeGreaterThan(0);
    });

    it('detects expired JWT correctly', () => {
      const pastSec = Math.floor(Date.now() / 1000) - 60;
      const token = createMockJwt(pastSec);

      setToken(token);
      expect(isTokenValid()).toBe(false);
      expect(msUntilExpiry()).toBe(0);
    });
  });

  describe('Catalog-Validated Access Permissions', () => {
    it('builds full catalog keys and enforces explicit admin grants', () => {
      const allKeys = allCatalogPermissionKeys();
      expect(allKeys).toContain('dashboard.behavior.read');
      expect(allKeys).toContain('users.behavior.read');
      expect(allKeys).toContain('catalog.products.write');

      expect(adminPermissionPayload(false, ['catalog.products.read'])).toEqual([]);
      expect(adminPermissionPayload(true, ['catalog.products.read'])).toEqual([
        'catalog.products.read',
      ]);
      expect(permissionLabel('dashboard.behavior.read')).toBe(
        'قیف فروش و رفتار کاربران · مشاهده',
      );
    });
  });
});
