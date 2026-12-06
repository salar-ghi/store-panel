import apiClient from '@/lib/api-client';
import { parseApiError } from '@/lib/notify-error';
import { filterEditableProfilePayload, ProfilePolicy } from '@/lib/profile-policy';
import { UserService } from '@/services/user-service';
import { useAuthStore } from '@/store/auth-store';
import { User as AuthUser } from '@/types/auth';
import {
  ChangePasswordPayload,
  DEFAULT_PROFILE_PREFERENCES,
  EditableProfileFields,
  ProfileFetchResult,
  ProfilePreferences,
  ProfileSaveResult,
  UserProfile,
} from '@/types/profile';

const PROFILE_STORAGE_PREFIX = 'store_panel_profile_v1_';

function profileStorageKey(user: Partial<AuthUser> | null | undefined): string {
  const identifier = user?.id || user?.username || user?.phoneNumber || 'anonymous';
  return `${PROFILE_STORAGE_PREFIX}${identifier}`;
}

function readLocalProfileExtras(user: Partial<AuthUser> | null | undefined): Partial<EditableProfileFields> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(profileStorageKey(user));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<EditableProfileFields>) : {};
  } catch {
    return {};
  }
}

function writeLocalProfileExtras(
  user: Partial<AuthUser> | null | undefined,
  data: Partial<EditableProfileFields>,
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const existing = readLocalProfileExtras(user);
    const merged: Partial<EditableProfileFields> = {
      ...existing,
      ...data,
      preferences: {
        ...DEFAULT_PROFILE_PREFERENCES,
        ...(existing.preferences ?? {}),
        ...(data.preferences ?? {}),
      },
    };
    localStorage.setItem(profileStorageKey(user), JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors
  }
}

function unwrapEnvelope<T>(raw: unknown): T {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if (
      'data' in obj &&
      obj.data !== undefined &&
      obj.data !== null &&
      ('success' in obj || 'statusCode' in obj || 'message' in obj || 'timestamp' in obj)
    ) {
      return obj.data as T;
    }
  }
  return raw as T;
}

export function getSavedPreferredLandingPage(
  user: Partial<AuthUser> | null | undefined,
): string {
  const local = readLocalProfileExtras(user);
  const path = local.preferences?.preferredLandingPage;
  return typeof path === 'string' && path.startsWith('/') ? path : '/';
}

function isMissingEndpointStatus(status?: number): boolean {
  return status === 404 || status === 405 || status === 501;
}

function buildMergedProfile(
  authUser: Partial<AuthUser> | null | undefined,
  serverData: Partial<UserProfile> | null | undefined,
  localExtras: Partial<EditableProfileFields>,
): UserProfile {
  const preferences: ProfilePreferences = {
    ...DEFAULT_PROFILE_PREFERENCES,
    ...(localExtras.preferences ?? {}),
    ...(serverData?.preferences ?? {}),
  };

  const roles = Array.isArray(serverData?.roles) && serverData.roles.length > 0
    ? serverData.roles
    : Array.isArray(authUser?.roles) && authUser.roles.length > 0
    ? authUser.roles
    : authUser?.role
    ? [authUser.role]
    : [];

  const permissions = Array.isArray(serverData?.permissions) && serverData.permissions.length > 0
    ? serverData.permissions
    : Array.isArray(authUser?.permissions)
    ? authUser.permissions
    : [];

  const isAdmin =
    typeof serverData?.isAdmin === 'boolean'
      ? serverData.isAdmin
      : typeof authUser?.isAdmin === 'boolean'
      ? authUser.isAdmin
      : roles.includes('Manager') || roles.includes('Admin');

  const pickStr = (
    serverVal?: string | null,
    authVal?: string | null,
    localVal?: string | null,
  ): string => {
    if (typeof serverVal === 'string' && serverVal.trim() !== '') return serverVal;
    if (typeof localVal === 'string' && localVal.trim() !== '') return localVal;
    if (typeof authVal === 'string' && authVal.trim() !== '') return authVal;
    return '';
  };

  return {
    id: serverData?.id || authUser?.id || '',
    username: serverData?.username || authUser?.username || localExtras.username || '',
    firstName: pickStr(serverData?.firstName, authUser?.firstName, localExtras.firstName),
    lastName: pickStr(serverData?.lastName, authUser?.lastName, localExtras.lastName),
    displayName: pickStr(serverData?.displayName, authUser?.displayName, localExtras.displayName),
    email: pickStr(serverData?.email, authUser?.email, localExtras.email),
    phoneNumber: pickStr(serverData?.phoneNumber, authUser?.phoneNumber, localExtras.phoneNumber),
    description: pickStr(serverData?.description, authUser?.description, localExtras.description),
    jobTitle: pickStr(serverData?.jobTitle, authUser?.jobTitle, localExtras.jobTitle),
    department: pickStr(serverData?.department, authUser?.department, localExtras.department),
    branchName: pickStr(serverData?.branchName, authUser?.branchName, localExtras.branchName),
    employeeCode: pickStr(serverData?.employeeCode, authUser?.employeeCode, localExtras.employeeCode),
    nationalCode: pickStr(serverData?.nationalCode, authUser?.nationalCode, localExtras.nationalCode),
    birthDate: pickStr(serverData?.birthDate, authUser?.birthDate, localExtras.birthDate),
    city: pickStr(serverData?.city, authUser?.city, localExtras.city),
    address: pickStr(serverData?.address, authUser?.address, localExtras.address),
    emergencyContact: pickStr(
      serverData?.emergencyContact,
      authUser?.emergencyContact,
      localExtras.emergencyContact,
    ),
    website: pickStr(serverData?.website, authUser?.website, localExtras.website),
    avatarUrl: pickStr(serverData?.avatarUrl, authUser?.avatarUrl, localExtras.avatarUrl),
    roles,
    permissions,
    isAdmin,
    preferences,
  };
}

export class EndpointUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EndpointUnavailableError';
  }
}

export const ProfileService = {
  async getMyProfile(authUser: AuthUser | null): Promise<ProfileFetchResult> {
    const localExtras = readLocalProfileExtras(authUser);

    try {
      const response = await apiClient.get<unknown>('/api/User/profile');
      const serverData = unwrapEnvelope<Partial<UserProfile>>(response.data);
      const profile = buildMergedProfile(authUser, serverData, localExtras);
      return {
        profile,
        syncSource: 'profile-api',
        backendProfileEndpointAvailable: true,
      };
    } catch (error) {
      const parsed = parseApiError(error);

      if (!isMissingEndpointStatus(parsed.status)) {
        // Endpoint exists, e.g. 403 or temporary error; still show local/auth profile safely with notice.
        return {
          profile: buildMergedProfile(authUser, null, localExtras),
          syncSource: 'local',
          backendProfileEndpointAvailable: true,
          serverErrorNotice: parsed.userMessage,
        };
      }

      // Dedicated /api/User/profile is not yet implemented on backend: try /api/User/users/{id} if id is known.
      if (authUser?.id) {
        try {
          const serverUser = await UserService.getUserById(authUser.id);
          return {
            profile: buildMergedProfile(authUser, serverUser as Partial<UserProfile>, localExtras),
            syncSource: 'users-api',
            backendProfileEndpointAvailable: false,
          };
        } catch {
          // Graceful fallback when user lacks users.users.read or endpoint fails
        }
      }

      return {
        profile: buildMergedProfile(authUser, null, localExtras),
        syncSource: 'local',
        backendProfileEndpointAvailable: false,
      };
    }
  },

  async updateMyProfile(
    authUser: AuthUser | null,
    values: EditableProfileFields,
    policy: ProfilePolicy,
  ): Promise<ProfileSaveResult> {
    const sanitizedPatch = filterEditableProfilePayload(values, policy);
    const currentLocal = readLocalProfileExtras(authUser);

    try {
      const response = await apiClient.put<unknown>('/api/User/profile', sanitizedPatch);
      const serverData = unwrapEnvelope<Partial<UserProfile>>(response.data);
      writeLocalProfileExtras(authUser, sanitizedPatch);
      const merged = buildMergedProfile(authUser, serverData, {
        ...currentLocal,
        ...sanitizedPatch,
      });

      useAuthStore.getState().updateUser({
        firstName: merged.firstName,
        lastName: merged.lastName,
        displayName: merged.displayName,
        email: merged.email,
        phoneNumber: merged.phoneNumber,
        description: merged.description,
        jobTitle: merged.jobTitle,
        department: merged.department,
        branchName: merged.branchName,
        employeeCode: merged.employeeCode,
        nationalCode: merged.nationalCode,
        birthDate: merged.birthDate,
        city: merged.city,
        address: merged.address,
        emergencyContact: merged.emergencyContact,
        website: merged.website,
        avatarUrl: merged.avatarUrl,
      });

      return {
        profile: merged,
        syncedWithServer: true,
        syncSource: 'profile-api',
      };
    } catch (error) {
      const parsed = parseApiError(error);
      if (!isMissingEndpointStatus(parsed.status)) {
        // Real validation or permission rejection from an existing /api/User/profile endpoint
        throw error;
      }

      // Dedicated /api/User/profile doesn't exist yet -> store locally & try /api/User/users/{id} for core fields if allowed
      writeLocalProfileExtras(authUser, sanitizedPatch);
      let syncedViaUsersApi = false;
      let serverUserData: Partial<UserProfile> | null = null;

      if (authUser?.id && policy.capabilities.isSystemAdmin) {
        try {
          const allRoles = await UserService.getAllRoles();
          const roleIds = allRoles
            .filter((r) => authUser.roles?.some((ur) => ur.toLowerCase() === r.name.toLowerCase()))
            .map((r) => String(r.id));

          if (roleIds.length > 0 && values.firstName.trim() && values.lastName.trim() && values.phoneNumber.trim()) {
            const updated = await UserService.updateUser(authUser.id, {
              firstName: sanitizedPatch.firstName ?? authUser.firstName ?? '',
              lastName: sanitizedPatch.lastName ?? authUser.lastName ?? '',
              email: sanitizedPatch.email ?? authUser.email,
              phoneNumber: sanitizedPatch.phoneNumber ?? authUser.phoneNumber,
              description: sanitizedPatch.description ?? authUser.description,
              roleIds,
              isAdmin: authUser.isAdmin,
              permissions: authUser.permissions,
            });
            syncedViaUsersApi = true;
            serverUserData = updated as Partial<UserProfile>;
          }
        } catch {
          // If PUT /api/User/users/{id} rejects (e.g. 403 or missing explicit permissions), keep honest local sync flag
        }
      }

      const merged = buildMergedProfile(authUser, serverUserData, {
        ...currentLocal,
        ...sanitizedPatch,
      });

      useAuthStore.getState().updateUser({
        firstName: merged.firstName,
        lastName: merged.lastName,
        displayName: merged.displayName,
        email: merged.email,
        phoneNumber: merged.phoneNumber,
        description: merged.description,
        jobTitle: merged.jobTitle,
        department: merged.department,
        branchName: merged.branchName,
        employeeCode: merged.employeeCode,
        nationalCode: merged.nationalCode,
        birthDate: merged.birthDate,
        city: merged.city,
        address: merged.address,
        emergencyContact: merged.emergencyContact,
        website: merged.website,
        avatarUrl: merged.avatarUrl,
      });

      return {
        profile: merged,
        syncedWithServer: syncedViaUsersApi,
        syncSource: syncedViaUsersApi ? 'users-api' : 'local',
      };
    }
  },

  async changeMyPassword(payload: ChangePasswordPayload): Promise<void> {
    const body = {
      currentPassword: payload.currentPassword,
      newPassword: payload.newPassword,
    };

    try {
      await apiClient.post('/api/Auth/change-password', body);
    } catch (error) {
      const parsed = parseApiError(error);
      if (!isMissingEndpointStatus(parsed.status)) {
        throw error;
      }

      try {
        await apiClient.post('/api/User/change-password', body);
      } catch (fallbackError) {
        const fallbackParsed = parseApiError(fallbackError);
        if (isMissingEndpointStatus(fallbackParsed.status)) {
          throw new EndpointUnavailableError(
            'سرویس تغییر رمز عبور (/api/Auth/change-password) هنوز در بک‌اند پیاده‌سازی نشده است.',
          );
        }
        throw fallbackError;
      }
    }
  },
};
