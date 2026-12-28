import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { User, LoginRequest, SignupRequest, AuthResponse, AuthPayload } from '@/types/auth';
import apiClient from '@/lib/api-client';
import { toast } from 'sonner';
import { persianNotification } from '@/lib/notification-message';
import { toEnglishDigits } from '@/lib/format';
import {
  ADMIN_ACCESS_DENIED_MESSAGE,
  hasAdminPanelRole,
} from '@/lib/admin-roles';
import {
  setToken,
  setRefreshToken,
  clearToken,
  isTokenValid,
  getToken,
  parseJwtRoles,
  parseJwtPermissions,
  parseJwtIdentity,
} from '@/lib/token';

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  login: (credentials: LoginRequest) => Promise<void>;
  signup: (userData: SignupRequest) => Promise<void>;
  logout: (opts?: { silent?: boolean; expired?: boolean }) => void;
  checkAuth: () => boolean;
  updateUser: (patch: Partial<User>) => void;
}

/**
 * Unwraps both RetailEcommerce's ApiResponse<T> (`{ success, data: { token, refreshToken, user } }`)
 * and direct `{ token, refreshToken, user }` responses.
 */
export function unwrapAuthPayload(raw: AuthResponse | null | undefined): AuthPayload {
  if (!raw || typeof raw !== 'object') return {};
  if (raw.data && typeof raw.data === 'object') {
    return raw.data;
  }
  return raw;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,

      checkAuth: () => {
        const valid = isTokenValid();
        if (!valid) {
          const hadToken = !!getToken();
          clearToken();
          set({ user: null, token: null, isAuthenticated: false });
          if (hadToken) {
            toast.error('نشست شما منقضی شده است، لطفاً دوباره وارد شوید', {
              id: 'auth-session-expired',
            });
          }
          return false;
        }
        const currentToken = getToken();
        const jwtRoles = currentToken ? parseJwtRoles(currentToken) : [];
        const jwtIdentity = currentToken ? parseJwtIdentity(currentToken) : {};
        const currentUser = get().user;
        const effectiveRoles = jwtRoles.length > 0 ? jwtRoles : currentUser?.roles;
        const effectiveSingleRole = jwtRoles.length > 0 ? undefined : currentUser?.role;
        const effectiveIsAdmin = currentUser?.isAdmin ?? jwtIdentity.isAdmin;

        if (!hasAdminPanelRole(effectiveRoles, effectiveSingleRole, effectiveIsAdmin)) {
          clearToken();
          set({
            user: null,
            token: null,
            isAuthenticated: false,
            error: ADMIN_ACCESS_DENIED_MESSAGE,
          });
          return false;
        }

        if (currentToken && currentToken !== get().token) {
          const jwtPermissions = parseJwtPermissions(currentToken);
          set({
            token: currentToken,
            isAuthenticated: true,
            user: currentUser
              ? {
                  ...currentUser,
                  id: currentUser.id || jwtIdentity.id || '',
                  roles: jwtRoles.length > 0 ? jwtRoles : currentUser.roles,
                  permissions: jwtPermissions.length > 0 ? jwtPermissions : currentUser.permissions,
                  isAdmin:
                    typeof currentUser.isAdmin === 'boolean'
                      ? currentUser.isAdmin
                      : jwtIdentity.isAdmin,
                }
              : currentUser,
          });
        }
        return true;
      },

      login: async (credentials) => {
        try {
          const normalizedCredentials: LoginRequest = {
            ...credentials,
            PhoneNumber: toEnglishDigits(credentials.PhoneNumber ?? '').trim(),
          };

          // Offline dev shortcut ONLY when no backend API URL is configured
          if (
            !import.meta.env.VITE_API_URL &&
            normalizedCredentials.PhoneNumber === 'admin' &&
            normalizedCredentials.password === '123456'
          ) {
            const adminUser: User = {
              id: '1',
              username: 'admin',
              phoneNumber: '1234567890',
              role: 'Admin',
              roles: ['Admin'],
            };
            setToken('dev-token');
            set({
              user: adminUser,
              token: 'dev-token',
              isAuthenticated: true,
              isLoading: false,
            });
            toast.success(persianNotification('Logged in as admin'), { id: 'auth-login-ok' });
            return;
          }

          set({ isLoading: true, error: null });
          const response = await apiClient.post<AuthResponse>(
            '/api/Auth/admin/login',
            normalizedCredentials,
          );
          const payload = unwrapAuthPayload(response.data);
          const resolvedToken = (payload.token || payload.accessToken || '').trim();

          if (!resolvedToken || resolvedToken === 'undefined') {
            throw new Error('توکن معتبر از سرور دریافت نشد');
          }

          const jwtRoles = parseJwtRoles(resolvedToken);
          const jwtPermissions = parseJwtPermissions(resolvedToken);
          const jwtIdentity = parseJwtIdentity(resolvedToken);
          const rawUser = payload.user;
          const roles =
            jwtRoles.length > 0
              ? jwtRoles
              : rawUser?.roles && rawUser.roles.length > 0
              ? rawUser.roles
              : rawUser?.role
              ? [rawUser.role]
              : [];
          const effectiveIsAdmin = rawUser?.isAdmin ?? jwtIdentity.isAdmin;

          if (
            !hasAdminPanelRole(
              roles,
              jwtRoles.length > 0 ? undefined : rawUser?.role,
              effectiveIsAdmin,
            )
          ) {
            clearToken();
            set({
              user: null,
              token: null,
              isAuthenticated: false,
              isLoading: false,
              error: ADMIN_ACCESS_DENIED_MESSAGE,
            });
            toast.error(ADMIN_ACCESS_DENIED_MESSAGE, { id: 'auth-role-denied' });
            return;
          }

          const permissions =
            rawUser?.permissions && rawUser.permissions.length > 0
              ? rawUser.permissions
              : jwtPermissions;

          const normalizedUser: User = rawUser
            ? {
                ...rawUser,
                id: rawUser.id || jwtIdentity.id || '',
                username:
                  rawUser.username || jwtIdentity.username || normalizedCredentials.PhoneNumber,
                phoneNumber:
                  rawUser.phoneNumber ||
                  jwtIdentity.phoneNumber ||
                  normalizedCredentials.PhoneNumber,
                email: rawUser.email ?? jwtIdentity.email,
                isAdmin: typeof rawUser.isAdmin === 'boolean' ? rawUser.isAdmin : jwtIdentity.isAdmin,
                roles,
                permissions,
                role: roles[0] || rawUser.role || '',
              }
            : {
                id: jwtIdentity.id || '',
                username: jwtIdentity.username || normalizedCredentials.PhoneNumber,
                phoneNumber: jwtIdentity.phoneNumber || normalizedCredentials.PhoneNumber,
                email: jwtIdentity.email,
                isAdmin: jwtIdentity.isAdmin,
                roles,
                permissions,
                role: roles[0] || '',
              };

          setToken(resolvedToken);
          if (payload.refreshToken) {
            setRefreshToken(payload.refreshToken);
          }

          set({
            user: normalizedUser,
            token: resolvedToken,
            isAuthenticated: true,
            isLoading: false,
            error: null,
          });

          toast.success(persianNotification('Logged in successfully'), { id: 'auth-login-ok' });
        } catch (error: unknown) {
          const errObj = error as {
            response?: { status?: number; data?: { message?: string } };
            message?: string;
          };
          const status = errObj.response?.status;
          const serverMsg = errObj.response?.data?.message || '';
          const message =
            status === 403
              ? /[\u0600-\u06ff]/.test(serverMsg)
                ? persianNotification(serverMsg, ADMIN_ACCESS_DENIED_MESSAGE)
                : ADMIN_ACCESS_DENIED_MESSAGE
              : status === 404
              ? 'مسیر ورود مدیر در سرور یافت نشد (404)'
              : persianNotification(
                  serverMsg || errObj.message || '',
                  'نام کاربری یا رمز عبور اشتباه است',
                );
          clearToken();
          set({ error: message, isLoading: false, isAuthenticated: false, token: null, user: null });
          toast.error(message, { id: status === 403 ? 'auth-role-denied' : 'auth-login-err' });
        }
      },

      signup: async (userData) => {
        try {
          set({ isLoading: true, error: null });
          await apiClient.post('/api/Auth/signup', userData);
          set({ isLoading: false });
          toast.success(persianNotification('Account created successfully'), {
            id: 'auth-signup-ok',
          });
        } catch (error: unknown) {
          const errObj = error as { response?: { data?: { message?: string } }; message?: string };
          const rawMsg = errObj.response?.data?.message || errObj.message || '';
          const message = persianNotification(rawMsg, 'ایجاد حساب کاربری ناموفق بود');
          set({ error: message, isLoading: false });
          toast.error(message, { id: 'auth-signup-err' });
        }
      },

      logout: (opts) => {
        clearToken();
        set({ user: null, token: null, isAuthenticated: false });
        if (!opts?.silent) {
          toast.success(
            opts?.expired ? 'نشست منقضی شد' : persianNotification('Logged out successfully'),
            { id: 'auth-logout' },
          );
        }
      },

      updateUser: (patch) =>
        set((state) => ({
          user: state.user ? { ...state.user, ...patch } : null,
        })),
    }),
    {
      name: 'auth-store',
    },
  ),
);

// Sync persisted state with token validity on app boot & purge legacy poisoned tokens
if (typeof window !== 'undefined') {
  const currentToken = getToken();
  const invalidDevTokenOnLiveApi = Boolean(import.meta.env.VITE_API_URL) && currentToken === 'dev-token';
  if (!isTokenValid() || invalidDevTokenOnLiveApi) {
    clearToken();
    useAuthStore.setState({ isAuthenticated: false, token: null, user: null });
  }
}
