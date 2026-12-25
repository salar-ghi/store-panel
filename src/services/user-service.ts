import apiClient from '@/lib/api-client';
import { User, Role, CreateUserRequest, CreateRoleRequest, UpdateUserRequest } from '@/types/user';
import { PaginationParams, PagedResult } from '@/types/pagination';
import { notifyApiError } from '@/lib/notify-error';

function unwrapApiEnvelope<T>(raw: unknown): T {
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

export function normalizeUserRecord(u: User): User {
  const roles = Array.isArray(u.roles) ? u.roles : [];
  const permissions = Array.isArray(u.permissions) ? u.permissions : [];
  const isAdmin =
    typeof u.isAdmin === 'boolean'
      ? u.isAdmin
      : roles.includes('Manager') || roles.includes('Admin');

  return {
    ...u,
    roles,
    permissions,
    isAdmin,
  };
}

function normalizeRoleRecord(r: Role): Role {
  return {
    ...r,
    id: String(r.id),
    permissions: Array.isArray(r.permissions) ? r.permissions : [],
  };
}

export class UserService {
  static async getAllUsers(): Promise<User[]> {
    const res = await this.getPagedUsers({ pageIndex: 1, pageSize: 1000 });
    return res.items;
  }

  static async getPagedUsers(
    params?: PaginationParams,
    options?: { signal?: AbortSignal },
  ): Promise<PagedResult<User>> {
    const pageIndex = params?.pageIndex ?? 1;
    const pageSize = params?.pageSize ?? 10;
    try {
      const cleanParams: Record<string, unknown> = {};
      if (params?.pageIndex != null) cleanParams.pageIndex = params.pageIndex;
      if (params?.pageSize != null) cleanParams.pageSize = params.pageSize;
      if (params?.search) cleanParams.search = params.search;
      if (params?.sortBy) cleanParams.sortBy = params.sortBy;

      const response = await apiClient.get<unknown>('/api/User/users', {
        params: cleanParams,
        signal: options?.signal,
      });
      const data = unwrapApiEnvelope<Record<string, unknown> | User[]>(response.data);

      if (Array.isArray(data)) {
        const users = data.map(normalizeUserRecord);
        return {
          items: users,
          totalCount: users.length,
          pageIndex,
          pageSize,
        };
      }

      const rawItems = data?.items ?? data?.data ?? data?.result ?? data?.value ?? [];
      const items = (Array.isArray(rawItems) ? (rawItems as User[]) : []).map(normalizeUserRecord);
      const totalCount = data?.totalCount ?? data?.total ?? data?.count ?? items.length;

      return {
        items,
        totalCount: typeof totalCount === 'number' ? totalCount : items.length,
        pageIndex: typeof data?.pageIndex === 'number' ? data.pageIndex : pageIndex,
        pageSize: typeof data?.pageSize === 'number' ? data.pageSize : pageSize,
      };
    } catch (error) {
      console.error('[user] GET /api/User/users failed:', error);
      notifyApiError(error, 'خطا در دریافت لیست کاربران');
      throw error;
    }
  }

  static async getUserById(id: string): Promise<User> {
    const response = await apiClient.get<unknown>(`/api/User/users/${id}`);
    const data = unwrapApiEnvelope<User>(response.data);
    return normalizeUserRecord(data);
  }

  static async createUser(userData: CreateUserRequest): Promise<User> {
    const payload: CreateUserRequest = {
      ...userData,
      username: userData.username || userData.phoneNumber,
      permissions: Array.isArray(userData.permissions) ? userData.permissions : [],
    };
    const response = await apiClient.post<unknown>('/api/User/users', payload);
    const data = unwrapApiEnvelope<User>(response.data);
    return normalizeUserRecord(data);
  }

  static async updateUser(id: string, userData: UpdateUserRequest): Promise<User> {
    try {
      const response = await apiClient.put<unknown>(`/api/User/users/${id}`, userData);
      const data = unwrapApiEnvelope<User>(response.data);
      return normalizeUserRecord(data);
    } catch (error) {
      console.error('Error updating user:', error);
      throw error;
    }
  }

  static async getAllRoles(): Promise<Role[]> {
    try {
      const response = await apiClient.get<unknown>('/api/User/roles');
      const unwrapped = unwrapApiEnvelope<Role[] | Record<string, unknown>>(response.data);
      const list = Array.isArray(unwrapped)
        ? unwrapped
        : ((unwrapped?.items ?? unwrapped?.data ?? unwrapped?.result ?? unwrapped?.value ?? []) as Role[]);
      return (Array.isArray(list) ? list : []).map(normalizeRoleRecord);
    } catch (error) {
      console.error('[user] GET /api/User/roles failed:', error);
      notifyApiError(error, 'خطا در دریافت لیست نقش‌ها');
      throw error;
    }
  }

  static async createRole(roleData: CreateRoleRequest): Promise<Role> {
    const payload: CreateRoleRequest = {
      name: roleData.name,
      permissions: Array.isArray(roleData.permissions) ? roleData.permissions : [],
    };
    const response = await apiClient.post<unknown>('/api/User/roles', payload);
    const data = unwrapApiEnvelope<Role>(response.data);
    return normalizeRoleRecord(data);
  }
}
