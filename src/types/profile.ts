export type PreferredLandingPage =
  | '/'
  | '/orders'
  | '/products'
  | '/inventory'
  | '/finance'
  | '/analytics'
  | '/profile';

export interface ProfilePreferences {
  preferredLandingPage: PreferredLandingPage;
  itemsPerPage: 10 | 20 | 50;
  compactMode: boolean;
  emailNotifications: boolean;
  smsNotifications: boolean;
  desktopNotifications: boolean;
  defaultAnalyticsRange: '7d' | '30d' | '90d';
  defaultBranchName: string;
  defaultWarehouseName: string;
}

export interface UserProfile {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  displayName: string;
  email: string;
  phoneNumber: string;
  description: string;
  jobTitle: string;
  department: string;
  branchName: string;
  employeeCode: string;
  nationalCode: string;
  birthDate: string;
  city: string;
  address: string;
  emergencyContact: string;
  website: string;
  avatarUrl: string;
  roles: string[];
  permissions: string[];
  isAdmin: boolean;
  preferences: ProfilePreferences;
}

export interface EditableProfileFields {
  firstName: string;
  lastName: string;
  displayName: string;
  username: string;
  email: string;
  phoneNumber: string;
  description: string;
  jobTitle: string;
  department: string;
  branchName: string;
  employeeCode: string;
  nationalCode: string;
  birthDate: string;
  city: string;
  address: string;
  emergencyContact: string;
  website: string;
  avatarUrl: string;
  preferences: ProfilePreferences;
}

export type ProfileSyncSource = 'profile-api' | 'users-api' | 'local';

export interface ProfileFetchResult {
  profile: UserProfile;
  syncSource: ProfileSyncSource;
  backendProfileEndpointAvailable: boolean;
  serverErrorNotice?: string;
}

export interface ProfileSaveResult {
  profile: UserProfile;
  syncedWithServer: boolean;
  syncSource: ProfileSyncSource;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export const DEFAULT_PROFILE_PREFERENCES: ProfilePreferences = {
  preferredLandingPage: '/',
  itemsPerPage: 10,
  compactMode: false,
  emailNotifications: true,
  smsNotifications: false,
  desktopNotifications: true,
  defaultAnalyticsRange: '7d',
  defaultBranchName: '',
  defaultWarehouseName: '',
};
