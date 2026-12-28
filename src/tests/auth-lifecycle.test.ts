import { describe, it, expect, vi, beforeEach } from 'bun:test';
import axios from 'axios';
import { toast } from 'sonner';
import apiClient, { refreshAuthToken } from '@/lib/api-client';
import { FinanceService } from '@/services/finance-service';
import { unwrapAuthPayload, useAuthStore } from '@/store/auth-store';
import {
  ALLOWED_ADMIN_PANEL_ROLES,
  ADMIN_ACCESS_DENIED_MESSAGE,
  hasAdminPanelRole,
} from '@/lib/admin-roles';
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
    useAuthStore.setState({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });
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

  describe('Admin Panel Role Allowlist & Session Enforcement', () => {
    function encodeUtf8Base64Url(obj: Record<string, unknown>): string {
      const bytes = new TextEncoder().encode(JSON.stringify(obj));
      let binary = '';
      for (const byte of bytes) {
        binary += String.fromCharCode(byte);
      }
      return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function createRoleJwt(expSeconds: number, roles: string[]): string {
      const header = encodeUtf8Base64Url({ alg: 'HS256', typ: 'JWT' });
      const payload = encodeUtf8Base64Url({
        sub: '99',
        exp: expSeconds,
        username: '09120000000',
        'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': roles,
      });
      return `${header}.${payload}.mockSig`;
    }

    it('allows admin, superadmin, administrator, manager, accountant, Persian roles, and isAdmin=true', () => {
      expect(ALLOWED_ADMIN_PANEL_ROLES).toEqual([
        'admin',
        'superadmin',
        'administrator',
        'manager',
        'accountant',
        'مدیر کل',
        'مدیر',
        'حسابدار',
      ]);
      expect(hasAdminPanelRole(['Admin'])).toBe(true);
      expect(hasAdminPanelRole(['SuperAdmin'])).toBe(true);
      expect(hasAdminPanelRole(['Administrator'])).toBe(true);
      expect(hasAdminPanelRole(['  MANAGER  '])).toBe(true);
      expect(hasAdminPanelRole(['AcCoUnTaNt'])).toBe(true);
      expect(hasAdminPanelRole(['مدیر کل'])).toBe(true);
      expect(hasAdminPanelRole(['مدیر'])).toBe(true);
      expect(hasAdminPanelRole(['حسابدار'])).toBe(true);
      expect(hasAdminPanelRole(['Customer', 'accountant'])).toBe(true);
      expect(hasAdminPanelRole([], 'Manager')).toBe(true);
      expect(hasAdminPanelRole([], null, true)).toBe(true);
      expect(hasAdminPanelRole(['User'], 'User', true)).toBe(true);

      expect(hasAdminPanelRole(['Customer'])).toBe(false);
      expect(hasAdminPanelRole(['User'], 'User', false)).toBe(false);
      expect(hasAdminPanelRole(['Guest'])).toBe(false);
      expect(hasAdminPanelRole([])).toBe(false);
      expect(hasAdminPanelRole(null, null, false)).toBe(false);
      expect(hasAdminPanelRole(undefined, 'customer')).toBe(false);
    });

    it('calls /api/Auth/admin/login and allows Admin, SuperAdmin, Manager, Accountant, and isAdmin=true', async () => {
      const expSec = Math.floor(Date.now() / 1000) + 3600;
      const cases = ['ADMIN', 'SuperAdmin', 'Administrator', 'manager', 'AcCoUnTaNt', 'مدیر کل'];

      for (const role of cases) {
        clearToken();
        useAuthStore.setState({ user: null, token: null, isAuthenticated: false, error: null });

        const jwt = createRoleJwt(expSec, [role]);
        let calledUrl = '';
        vi.spyOn(apiClient, 'post').mockImplementationOnce(async (url: string) => {
          calledUrl = url;
          return {
            data: {
              success: true,
              data: {
                token: jwt,
                refreshToken: `rt-${role}`,
                user: { id: '99', username: '09120000000', roles: [role] },
              },
            },
          };
        });

        await useAuthStore.getState().login({ PhoneNumber: '09120000000', password: 'secret' });

        expect(calledUrl).toBe('/api/Auth/admin/login');
        expect(getToken()).toBe(jwt);
        expect(getRefreshToken()).toBe(`rt-${role}`);
        expect(useAuthStore.getState().isAuthenticated).toBe(true);
        expect(useAuthStore.getState().checkAuth()).toBe(true);
      }

      // isAdmin=true with empty roles also succeeds on login & checkAuth
      clearToken();
      useAuthStore.setState({ user: null, token: null, isAuthenticated: false, error: null });
      const isAdminJwt = `${encodeUtf8Base64Url({ alg: 'HS256', typ: 'JWT' })}.${encodeUtf8Base64Url({
        sub: '100',
        exp: expSec,
        username: 'super_owner',
        isAdmin: true,
      })}.mockSig`;
      vi.spyOn(apiClient, 'post').mockImplementationOnce(async () => ({
        data: {
          success: true,
          data: {
            token: isAdminJwt,
            refreshToken: 'rt-is-admin',
            user: { id: '100', username: 'super_owner', roles: [], isAdmin: true },
          },
        },
      }));

      await useAuthStore.getState().login({ PhoneNumber: 'super_owner', password: 'secret' });
      expect(getToken()).toBe(isAdminJwt);
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().checkAuth()).toBe(true);
    });

    it('normalizes Persian/Arabic digits and trims PhoneNumber before /api/Auth/admin/login', async () => {
      const expSec = Math.floor(Date.now() / 1000) + 3600;
      const jwt = createRoleJwt(expSec, ['SuperAdmin']);
      let sentBody: unknown = null;

      vi.spyOn(apiClient, 'post').mockImplementationOnce(async (_url: string, body: unknown) => {
        sentBody = body;
        return {
          data: {
            success: true,
            data: {
              token: jwt,
              user: { id: '101', username: '09123456789', roles: ['SuperAdmin'], isAdmin: true },
            },
          },
        };
      });

      await useAuthStore
        .getState()
        .login({ PhoneNumber: '  ۰۹۱۲۳۴۵٦٧٨٩  ', password: 'secret' });

      expect(sentBody).toEqual({
        PhoneNumber: '09123456789',
        password: 'secret',
      });
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
    });

    it('surfaces clear Persian 404 error when /api/Auth/admin/login returns 404', async () => {
      const toastErrorSpy = vi.spyOn(toast, 'error').mockImplementation(() => 'mock-id');
      vi.spyOn(apiClient, 'post').mockRejectedValueOnce({
        response: { status: 404, data: {} },
      });

      await useAuthStore.getState().login({ PhoneNumber: '09120000000', password: 'secret' });

      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().error).toBe('مسیر ورود مدیر در سرور یافت نشد (404)');
      expect(toastErrorSpy).toHaveBeenCalledWith('مسیر ورود مدیر در سرور یافت نشد (404)', {
        id: 'auth-login-err',
      });
    });

    it('rejects Customer, User, Guest, and empty roles on login without storing tokens', async () => {
      const expSec = Math.floor(Date.now() / 1000) + 3600;
      const deniedCases: string[][] = [['Customer'], ['User'], ['Guest'], []];
      const toastErrorSpy = vi.spyOn(toast, 'error').mockImplementation(() => 'mock-id');

      for (const roles of deniedCases) {
        clearToken();
        toastErrorSpy.mockClear();
        useAuthStore.setState({ user: null, token: null, isAuthenticated: false, error: null });

        const jwt = createRoleJwt(expSec, roles);
        vi.spyOn(apiClient, 'post').mockImplementationOnce(async () => ({
          data: {
            success: true,
            data: {
              token: jwt,
              refreshToken: 'should-never-be-stored',
              user: { id: '50', username: '09121111111', roles },
            },
          },
        }));

        await useAuthStore.getState().login({ PhoneNumber: '09121111111', password: 'secret' });

        expect(getToken()).toBeNull();
        expect(getRefreshToken()).toBeNull();
        expect(mockStorage['auth-token']).toBeUndefined();
        expect(mockStorage['auth-refresh-token']).toBeUndefined();
        expect(useAuthStore.getState().isAuthenticated).toBe(false);
        expect(useAuthStore.getState().token).toBeNull();
        expect(useAuthStore.getState().user).toBeNull();
        expect(useAuthStore.getState().error).toBe(ADMIN_ACCESS_DENIED_MESSAGE);
        expect(toastErrorSpy).toHaveBeenCalledWith(ADMIN_ACCESS_DENIED_MESSAGE, {
          id: 'auth-role-denied',
        });
      }
    });

    it('trusts JWT roles over spoofed user.role/roles on login and checkAuth', async () => {
      const expSec = Math.floor(Date.now() / 1000) + 3600;
      const customerJwt = createRoleJwt(expSec, ['Customer']);

      vi.spyOn(apiClient, 'post').mockImplementationOnce(async () => ({
        data: {
          success: true,
          data: {
            token: customerJwt,
            refreshToken: 'rt-spoof',
            user: { id: '77', username: '09122222222', role: 'Admin', roles: ['Admin'] },
          },
        },
      }));

      await useAuthStore.getState().login({ PhoneNumber: '09122222222', password: 'secret' });
      expect(getToken()).toBeNull();
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().error).toBe(ADMIN_ACCESS_DENIED_MESSAGE);

      setToken(customerJwt);
      useAuthStore.setState({
        token: customerJwt,
        isAuthenticated: true,
        user: { id: '77', username: '09122222222', role: 'Admin', roles: ['Admin'] },
      });

      expect(useAuthStore.getState().checkAuth()).toBe(false);
      expect(getToken()).toBeNull();
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().error).toBe(ADMIN_ACCESS_DENIED_MESSAGE);
    });

    it('evicts stored sessions belonging to non-allowed or empty roles during checkAuth', () => {
      const expSec = Math.floor(Date.now() / 1000) + 3600;
      const cases: string[][] = [['Customer'], ['User'], ['Guest'], []];

      for (const roles of cases) {
        const jwt = createRoleJwt(expSec, roles);
        setToken(jwt);
        setRefreshToken('rt-old');
        useAuthStore.setState({
          token: jwt,
          isAuthenticated: true,
          error: null,
          user: { id: '88', username: '09123333333', roles },
        });

        expect(useAuthStore.getState().checkAuth()).toBe(false);
        expect(getToken()).toBeNull();
        expect(getRefreshToken()).toBeNull();
        expect(useAuthStore.getState().user).toBeNull();
        expect(useAuthStore.getState().token).toBeNull();
        expect(useAuthStore.getState().isAuthenticated).toBe(false);
        expect(useAuthStore.getState().error).toBe(ADMIN_ACCESS_DENIED_MESSAGE);
      }
    });

    it('surfaces ADMIN_ACCESS_DENIED_MESSAGE on 403 from /api/Auth/admin/login', async () => {
      const toastErrorSpy = vi.spyOn(toast, 'error').mockImplementation(() => 'mock-id');

      for (const message of [undefined, 'Forbidden: role not allowed']) {
        toastErrorSpy.mockClear();
        vi.spyOn(apiClient, 'post').mockRejectedValueOnce({
          response: {
            status: 403,
            data: message ? { message } : {},
          },
        });

        await useAuthStore.getState().login({ PhoneNumber: '09124444444', password: 'secret' });

        expect(getToken()).toBeNull();
        expect(useAuthStore.getState().isAuthenticated).toBe(false);
        expect(useAuthStore.getState().error).toBe(ADMIN_ACCESS_DENIED_MESSAGE);
        expect(useAuthStore.getState().error).not.toBe('نام کاربری یا رمز عبور اشتباه است');
        expect(toastErrorSpy).toHaveBeenCalledWith(ADMIN_ACCESS_DENIED_MESSAGE, {
          id: 'auth-role-denied',
        });
      }

      const customPersian = 'حساب مشتری مجاز به ورود به پنل مدیریت نیست.';
      vi.spyOn(apiClient, 'post').mockRejectedValueOnce({
        response: {
          status: 403,
          data: { message: customPersian },
        },
      });
      await useAuthStore.getState().login({ PhoneNumber: '09124444444', password: 'secret' });
      expect(useAuthStore.getState().error).toBe(customPersian);
    });

    it('uses /api/Auth/admin/refresh and clears tokens with unauthorized redirect on 403', async () => {
      const expSec = Math.floor(Date.now() / 1000) + 3600;
      setToken(createRoleJwt(expSec, ['Admin']));
      setRefreshToken('rt-admin');

      const originalWindow = (globalThis as { window?: unknown }).window;
      const fakeLocation = { pathname: '/dashboard', href: '/dashboard' };
      (globalThis as unknown as { window: { location: typeof fakeLocation } }).window = {
        location: fakeLocation,
      };

      try {
        let refreshUrl = '';
        vi.spyOn(axios, 'post').mockImplementationOnce(async (url: string) => {
          refreshUrl = url;
          throw { response: { status: 403 } };
        });

        const refreshed = await refreshAuthToken();
        expect(refreshUrl.endsWith('/api/Auth/admin/refresh')).toBe(true);
        expect(refreshed).toBeNull();
        expect(getToken()).toBeNull();
        expect(getRefreshToken()).toBeNull();
        expect(fakeLocation.href).toBe('/login?unauthorized=1');
      } finally {
        if (originalWindow === undefined) {
          delete (globalThis as { window?: unknown }).window;
        } else {
          (globalThis as { window?: unknown }).window = originalWindow;
        }
      }
    });
  });
});
