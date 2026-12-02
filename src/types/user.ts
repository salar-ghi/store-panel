export interface User {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  email?: string;
  phoneNumber: string;
  description?: string;
  roles: string[];
  permissions?: string[];
  isAdmin?: boolean;
}

export interface Role {
  id: string;
  name: string;
  permissions?: string[];
}

export interface CreateUserRequest {
  firstName: string;
  lastName: string;
  username?: string;
  email: string;
  phoneNumber: string;
  description?: string;
  roleIds: string[];
  isAdmin?: boolean;
  permissions?: string[];
}

export interface CreateRoleRequest {
  name: string;
  permissions?: string[];
}

export interface UpdateUserRequest {
  firstName: string;
  lastName: string;
  email?: string;
  phoneNumber: string;
  description?: string;
  roleIds: string[];
  isAdmin?: boolean;
  permissions?: string[];
}

export type Permission = 'read' | 'write' | 'update' | 'delete' | 'all';

export const AVAILABLE_PERMISSIONS: Permission[] = ['read', 'write', 'update', 'delete', 'all'];
