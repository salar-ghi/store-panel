export interface LoginRequest {
  PhoneNumber: string;
  password: string;
}

export interface SignupRequest {
  username: string;
  phoneNumber: string;
  password: string;
  role: string;
}

export interface AuthPayload {
  token?: string;
  accessToken?: string;
  refreshToken?: string;
  user?: User;
}

/**
 * Supports both RetailEcommerce's ApiResponse<T> envelope:
 *   { success: true, message: "...", data: { token, refreshToken, user } }
 * and flat payloads:
 *   { token, refreshToken, user }
 */
export interface AuthResponse extends AuthPayload {
  success?: boolean;
  message?: string;
  data?: AuthPayload;
}

export interface User {
  id: string;
  firstName?: string;
  lastName?: string;
  displayName?: string;
  username: string;
  email?: string;
  phoneNumber: string;
  description?: string;
  role?: string;
  roles?: string[];
  permissions?: string[];
  isAdmin?: boolean;
  jobTitle?: string;
  department?: string;
  branchName?: string;
  employeeCode?: string;
  nationalCode?: string;
  birthDate?: string;
  city?: string;
  address?: string;
  emergencyContact?: string;
  website?: string;
  avatarUrl?: string;
}
