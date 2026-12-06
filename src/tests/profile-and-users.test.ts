import { describe, it, expect, vi, beforeEach } from 'bun:test';
import apiClient from '@/lib/api-client';
import { parseApiError, extractMissingPermission } from '@/lib/notify-error';
import { persianNotification } from '@/lib/notification-message';
import { parseJwtPermissions, parseJwtIdentity, clearToken, setToken } from '@/lib/token';
import { UserService } from '@/services/user-service';
import { ProfileService, getSavedPreferredLandingPage } from '@/services/profile-service';
import { resolveProfilePolicy, filterEditableProfilePayload } from '@/lib/profile-policy';
import { DEFAULT_PROFILE_PREFERENCES, EditableProfileFields } from '@/types/profile';
import { useAuthStore } from '@/store/auth-store';

function createMockJwt(claims: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, ...claims }),
  );
  return `${header}.${payload}.sig`;
}

describe('403 Permission Parsing, UserService Unwrapping, and Role-Aware Profile', () => {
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
    useAuthStore.setState({ user: null, token: null, isAuthenticated: false });
  });

  describe('403 Forbidden & Missing Permission Parsing', () => {
    it('extracts missing permission key and builds clear Persian message', () => {
      const axios403 = {
        response: {
          status: 403,
          data: {
            success: false,
            statusCode: 403,
            errorCode: 'forbidden',
            message: "Missing required permission 'users.users.read'.",
            path: '/api/User/users',
          },
        },
      };

      expect(extractMissingPermission("Missing required permission 'users.users.read'.")).toBe(
        'users.users.read',
      );
      const parsed = parseApiError(axios403, 'خطا در دریافت لیست کاربران');
      expect(parsed.status).toBe(403);
      expect(parsed.isForbidden).toBe(true);
      expect(parsed.missingPermission).toBe('users.users.read');
      expect(parsed.missingPermissionLabel).toBe('کاربران و مدیران · مشاهده');
      expect(parsed.userMessage).toContain('users.users.read');
      expect(parsed.userMessage).toContain('کاربران و مدیران · مشاهده');
      expect(persianNotification("Missing required permission 'users.users.read'.")).toContain(
        'users.users.read',
      );
    });

    it('extracts ASP.NET validation dictionary errors when top-level message is empty', () => {
      const validationErr = {
        response: {
          status: 400,
          data: {
            errors: {
              Email: ['ایمیل واردشده تکراری است'],
            },
          },
        },
      };
      const parsed = parseApiError(validationErr);
      expect(parsed.status).toBe(400);
      expect(parsed.userMessage).toBe('ایمیل واردشده تکراری است');
    });
  });

  describe('JWT Claims & UserService Envelope Unwrapping', () => {
    it('extracts permissions and identity claims from ASP.NET Core JWTs', () => {
      const token = createMockJwt({
        sub: 'user-42',
        unique_name: 'admin_seed',
        email: 'admin@store.ir',
        phone_number: '09120000000',
        permissions: ['users.users.read', 'catalog.products.write'],
        isAdmin: true,
      });

      expect(parseJwtPermissions(token)).toEqual(['users.users.read', 'catalog.products.write']);
      expect(parseJwtIdentity(token)).toEqual({
        id: 'user-42',
        username: 'admin_seed',
        email: 'admin@store.ir',
        phoneNumber: '09120000000',
        isAdmin: true,
      });
    });

    it('unwraps ApiResponse envelope in UserService.getPagedUsers and getAllRoles', async () => {
      vi.spyOn(apiClient, 'get')
        .mockResolvedValueOnce({
          data: {
            success: true,
            data: {
              items: [
                {
                  id: '1',
                  firstName: 'علی',
                  lastName: 'رضایی',
                  username: 'ali',
                  phoneNumber: '09121112233',
                  roles: ['Admin'],
                  isAdmin: true,
                  permissions: ['users.users.read'],
                },
              ],
              totalCount: 1,
              pageIndex: 1,
              pageSize: 10,
            },
          },
        })
        .mockResolvedValueOnce({
          data: {
            success: true,
            data: [{ id: 10, name: 'Admin', permissions: ['users.users.read'] }],
          },
        });

      const paged = await UserService.getPagedUsers({ pageIndex: 1, pageSize: 10 });
      expect(paged.items).toHaveLength(1);
      expect(paged.items[0].isAdmin).toBe(true);
      expect(paged.items[0].permissions).toEqual(['users.users.read']);

      const roles = await UserService.getAllRoles();
      expect(roles).toEqual([
        { id: '10', name: 'Admin', permissions: ['users.users.read'] },
      ]);
    });
  });

  describe('Role-Based Profile Policy & ProfileService', () => {
    it('restricts username, phoneNumber, jobTitle, and employeeCode for basic Staff role', () => {
      const policy = resolveProfilePolicy({
        id: 'u-staff',
        username: 'staff1',
        phoneNumber: '09120000001',
        roles: ['Staff'],
        permissions: ['orders.orders.read'],
        isAdmin: false,
      });

      expect(policy.tier).toBe('staff');
      expect(policy.canEditField('firstName')).toBe(true);
      expect(policy.canEditField('lastName')).toBe(true);
      expect(policy.canEditField('description')).toBe(true);
      expect(policy.canEditField('username')).toBe(false);
      expect(policy.canEditField('phoneNumber')).toBe(false);
      expect(policy.canEditField('employeeCode')).toBe(false);
      expect(policy.canEditField('jobTitle')).toBe(false);

      const submitted: EditableProfileFields = {
        firstName: 'سارا',
        lastName: 'احمدی',
        displayName: 'سارا',
        username: 'hacked_username',
        email: 'sara@example.com',
        phoneNumber: '09999999999',
        description: 'اپراتور فروش',
        jobTitle: 'CEO',
        department: 'مدیریت',
        branchName: 'مرکزی',
        employeeCode: 'EMP-999',
        nationalCode: '1234567890',
        birthDate: '1375/01/01',
        city: 'تهران',
        address: 'خیابان ولیعصر',
        emergencyContact: '09123334455',
        website: '',
        avatarUrl: '',
        preferences: DEFAULT_PROFILE_PREFERENCES,
      };

      const filtered = filterEditableProfilePayload(submitted, policy);
      expect(filtered.firstName).toBe('سارا');
      expect(filtered.username).toBeUndefined();
      expect(filtered.phoneNumber).toBeUndefined();
      expect(filtered.employeeCode).toBeUndefined();
      expect(filtered.jobTitle).toBeUndefined();
    });

    it('grants specialist roles (Warehouse / Finance) organizational fields while locking admin-only login fields', () => {
      const policy = resolveProfilePolicy({
        id: 'u-inv',
        username: 'warehouse_1',
        phoneNumber: '09120000002',
        roles: ['Warehouse'],
        permissions: ['inventory.stock.read'],
        isAdmin: false,
      });

      expect(policy.tier).toBe('specialist');
      expect(policy.capabilities.isInventory).toBe(true);
      expect(policy.canEditField('jobTitle')).toBe(true);
      expect(policy.canEditField('department')).toBe(true);
      expect(policy.canEditField('branchName')).toBe(true);
      expect(policy.canEditField('username')).toBe(false);
      expect(policy.canEditField('phoneNumber')).toBe(false);
      expect(policy.canEditField('employeeCode')).toBe(false);
    });

    it('grants full editable fields to Admin / Manager and persists via PUT /api/User/profile when available', async () => {
      const adminUser = {
        id: 'u-admin',
        username: 'admin',
        phoneNumber: '09120000000',
        roles: ['Admin'],
        permissions: ['users.users.read', 'users.users.update'],
        isAdmin: true,
      };
      useAuthStore.setState({ user: adminUser, token: 'tok', isAuthenticated: true });

      const policy = resolveProfilePolicy(adminUser);
      expect(policy.tier).toBe('admin');
      expect(policy.canEditField('username')).toBe(true);
      expect(policy.canEditField('phoneNumber')).toBe(true);
      expect(policy.canEditField('jobTitle')).toBe(true);

      let capturedPayload: Record<string, unknown> | null = null;
      vi.spyOn(apiClient, 'put').mockImplementationOnce(async (_url, body) => {
        capturedPayload = body as Record<string, unknown>;
        return {
          data: {
            success: true,
            data: {
              ...adminUser,
              firstName: 'سالار',
              lastName: 'محمدی',
              jobTitle: 'مدیر کل فروشگاه',
            },
          },
        };
      });

      const result = await ProfileService.updateMyProfile(
        adminUser,
        {
          firstName: 'سالار',
          lastName: 'محمدی',
          displayName: 'سالار محمدی',
          username: 'admin',
          email: 'salar@store.ir',
          phoneNumber: '09120000000',
          description: 'توضیحات مدیر',
          jobTitle: 'مدیر کل فروشگاه',
          department: 'مدیریت',
          branchName: 'شعبه مرکزی',
          employeeCode: 'ADM-01',
          nationalCode: '',
          birthDate: '',
          city: 'تهران',
          address: '',
          emergencyContact: '',
          website: '',
          avatarUrl: '',
          preferences: DEFAULT_PROFILE_PREFERENCES,
        },
        policy,
      );

      expect(result.syncedWithServer).toBe(true);
      expect(result.syncSource).toBe('profile-api');
      expect(capturedPayload?.firstName).toBe('سالار');
      expect(useAuthStore.getState().user?.firstName).toBe('سالار');
    });

    it('falls back cleanly to local storage when /api/User/profile returns 404', async () => {
      const staffUser = {
        id: '',
        username: 'operator',
        phoneNumber: '09125556677',
        roles: ['Staff'],
        isAdmin: false,
      };
      useAuthStore.setState({ user: staffUser, token: 'tok', isAuthenticated: true });
      const policy = resolveProfilePolicy(staffUser);

      vi.spyOn(apiClient, 'put').mockRejectedValueOnce({
        response: { status: 404 },
      });

      const saveRes = await ProfileService.updateMyProfile(
        staffUser,
        {
          firstName: 'مریم',
          lastName: 'کریمی',
          displayName: '',
          username: 'operator',
          email: 'maryam@store.ir',
          phoneNumber: '09125556677',
          description: 'کارشناس سفارشات',
          jobTitle: '',
          department: '',
          branchName: '',
          employeeCode: '',
          nationalCode: '',
          birthDate: '',
          city: 'اصفهان',
          address: '',
          emergencyContact: '',
          website: '',
          avatarUrl: '',
          preferences: DEFAULT_PROFILE_PREFERENCES,
        },
        policy,
      );

      expect(saveRes.syncedWithServer).toBe(false);
      expect(saveRes.syncSource).toBe('local');
      expect(saveRes.profile.firstName).toBe('مریم');
      expect(saveRes.profile.city).toBe('اصفهان');

      vi.spyOn(apiClient, 'get').mockRejectedValueOnce({
        response: { status: 404 },
      });

      const fetchRes = await ProfileService.getMyProfile(useAuthStore.getState().user);
      expect(fetchRes.backendProfileEndpointAvailable).toBe(false);
      expect(fetchRes.profile.firstName).toBe('مریم');
      expect(fetchRes.profile.city).toBe('اصفهان');
      expect(getSavedPreferredLandingPage(useAuthStore.getState().user)).toBe('/');
    });

    it('syncs rotated JWT token and permissions on checkAuth and reads saved landing page', async () => {
      const staffUser = {
        id: 'u-2',
        username: 'salar',
        phoneNumber: '09120000010',
        roles: ['Manager'],
        permissions: [],
        isAdmin: true,
      };
      useAuthStore.setState({ user: staffUser, token: 'old-tok', isAuthenticated: true });
      const rotatedToken = createMockJwt({
        sub: 'u-2',
        roles: ['Manager'],
        permissions: ['users.users.read', 'users.roles.read'],
      });
      setToken(rotatedToken);

      expect(useAuthStore.getState().checkAuth()).toBe(true);
      expect(useAuthStore.getState().token).toBe(rotatedToken);
      expect(useAuthStore.getState().user?.permissions).toEqual([
        'users.users.read',
        'users.roles.read',
      ]);

      const policy = resolveProfilePolicy(useAuthStore.getState().user);
      vi.spyOn(apiClient, 'put').mockRejectedValueOnce({ response: { status: 404 } });
      vi.spyOn(apiClient, 'get').mockRejectedValueOnce({ response: { status: 403 } });

      await ProfileService.updateMyProfile(
        useAuthStore.getState().user,
        {
          firstName: 'سالار',
          lastName: 'گرامی',
          displayName: '',
          username: 'salar',
          email: '',
          phoneNumber: '09120000010',
          description: '',
          jobTitle: '',
          department: '',
          branchName: '',
          employeeCode: '',
          nationalCode: '',
          birthDate: '',
          city: '',
          address: '',
          emergencyContact: '',
          website: '',
          avatarUrl: '',
          preferences: {
            ...DEFAULT_PROFILE_PREFERENCES,
            preferredLandingPage: '/orders',
          },
        },
        policy,
      );

      expect(getSavedPreferredLandingPage(useAuthStore.getState().user)).toBe('/orders');
    });
  });
});
