import { User as AuthUser } from '@/types/auth';
import { EditableProfileFields, PreferredLandingPage } from '@/types/profile';

export type ProfileFieldKey = keyof Omit<EditableProfileFields, 'preferences'>;

export interface ProfileCapabilities {
  isSystemAdmin: boolean;
  isManager: boolean;
  isFinance: boolean;
  isInventory: boolean;
  isAnalytics: boolean;
}

export interface ProfileFieldMatrixItem {
  key: ProfileFieldKey;
  label: string;
  category: 'identity' | 'organization' | 'contact';
  editable: boolean;
  requiredRoleLabel: string;
  reason?: string;
}

export interface LandingPageOption {
  value: PreferredLandingPage;
  label: string;
}

export interface ProfilePolicy {
  tier: 'admin' | 'manager' | 'specialist' | 'staff';
  tierLabel: string;
  capabilities: ProfileCapabilities;
  editableFields: Record<ProfileFieldKey, boolean>;
  fieldReasons: Partial<Record<ProfileFieldKey, string>>;
  availableLandingPages: LandingPageOption[];
  canEditField: (key: ProfileFieldKey) => boolean;
  getFieldMatrix: () => ProfileFieldMatrixItem[];
}

function hasRole(roles: string[], candidates: string[]): boolean {
  const lower = roles.map((r) => r.trim().toLowerCase());
  return candidates.some((c) => lower.includes(c.toLowerCase()));
}

function hasPermPrefix(permissions: string[], prefixes: string[]): boolean {
  return permissions.some((p) => prefixes.some((prefix) => p.startsWith(prefix)));
}

export function resolveProfilePolicy(user: Partial<AuthUser> | null | undefined): ProfilePolicy {
  const roles = Array.isArray(user?.roles)
    ? user.roles
    : user?.role
    ? [user.role]
    : [];
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];

  const isSystemAdmin =
    user?.isAdmin === true ||
    hasRole(roles, ['admin', 'superadmin', 'manager']) ||
    permissions.includes('users.users.update');

  const isManager =
    isSystemAdmin ||
    hasRole(roles, ['branchmanager', 'branch_manager', 'financemanager', 'finance_manager']);

  const isFinance =
    isSystemAdmin ||
    hasRole(roles, ['financemanager', 'finance_manager', 'accountant', 'branchmanager', 'branch_manager']) ||
    hasPermPrefix(permissions, ['finance.']);

  const isInventory =
    isSystemAdmin ||
    hasRole(roles, ['warehouse', 'inventory', 'storekeeper']) ||
    hasPermPrefix(permissions, ['inventory.']);

  const isAnalytics =
    isSystemAdmin ||
    hasRole(roles, ['analytics', 'developer']) ||
    hasPermPrefix(permissions, ['dashboard.analytics', 'dashboard.behavior', 'users.behavior']);

  const capabilities: ProfileCapabilities = {
    isSystemAdmin,
    isManager,
    isFinance,
    isInventory,
    isAnalytics,
  };

  const tier: ProfilePolicy['tier'] = isSystemAdmin
    ? 'admin'
    : isManager
    ? 'manager'
    : isFinance || isInventory || isAnalytics
    ? 'specialist'
    : 'staff';

  const tierLabel =
    tier === 'admin'
      ? 'مدیر سیستم (دسترسی کامل پروفایل)'
      : tier === 'manager'
      ? 'مدیر بخش (ویرایش هویت و اطلاعات سازمانی)'
      : tier === 'specialist'
      ? 'کارشناس تخصصی (ویرایش اطلاعات شخصی و پیکربندی کاری)'
      : 'کاربر / پرسنل (ویرایش اطلاعات شخصی)';

  const canEditOrgMeta = isManager || isFinance || isInventory || isAnalytics;

  const editableFields: Record<ProfileFieldKey, boolean> = {
    firstName: true,
    lastName: true,
    displayName: true,
    email: true,
    nationalCode: true,
    birthDate: true,
    city: true,
    address: true,
    emergencyContact: true,
    website: true,
    description: true,
    avatarUrl: true,
    jobTitle: canEditOrgMeta,
    department: canEditOrgMeta,
    branchName: isManager || isFinance || isInventory,
    username: isSystemAdmin,
    phoneNumber: isSystemAdmin,
    employeeCode: isSystemAdmin,
  };

  const fieldReasons: Partial<Record<ProfileFieldKey, string>> = {};
  if (!editableFields.username) {
    fieldReasons.username = 'تغییر نام کاربری ورود فقط برای نقش مدیر سیستم مجاز است';
  }
  if (!editableFields.phoneNumber) {
    fieldReasons.phoneNumber = 'شماره موبایل شناسه ورود است و فقط توسط مدیر سیستم قابل تغییر است';
  }
  if (!editableFields.employeeCode) {
    fieldReasons.employeeCode = 'کد پرسنلی فقط توسط مدیر سیستم ثبت یا ویرایش می‌شود';
  }
  if (!editableFields.jobTitle) {
    fieldReasons.jobTitle = 'تغییر سمت سازمانی نیازمند نقش مدیریتی یا کارشناسی است';
  }
  if (!editableFields.department) {
    fieldReasons.department = 'تغییر دپارتمان نیازمند نقش مدیریتی یا کارشناسی است';
  }
  if (!editableFields.branchName) {
    fieldReasons.branchName = 'تغییر شعبه محل خدمت برای نقش‌های مدیریت، مالی و انبار مجاز است';
  }

  const landingOptions: LandingPageOption[] = [
    { value: '/', label: 'داشبورد اصلی' },
    { value: '/profile', label: 'پروفایل من' },
  ];
  if (isSystemAdmin || hasPermPrefix(permissions, ['orders.']) || hasRole(roles, ['staff'])) {
    landingOptions.push({ value: '/orders', label: 'مدیریت سفارشات' });
  }
  if (isSystemAdmin || hasPermPrefix(permissions, ['catalog.']) || hasRole(roles, ['staff'])) {
    landingOptions.push({ value: '/products', label: 'مدیریت محصولات' });
  }
  if (isInventory) {
    landingOptions.push({ value: '/inventory', label: 'موجودی و انبارداری' });
  }
  if (isFinance) {
    landingOptions.push({ value: '/finance', label: 'داشبورد مالی' });
  }
  if (isAnalytics) {
    landingOptions.push({ value: '/analytics', label: 'گزارش‌ها و تحلیل‌ها' });
  }

  const FIELD_LABELS: Array<{
    key: ProfileFieldKey;
    label: string;
    category: ProfileFieldMatrixItem['category'];
    requiredRoleLabel: string;
  }> = [
    { key: 'firstName', label: 'نام', category: 'identity', requiredRoleLabel: 'همه نقش‌ها' },
    { key: 'lastName', label: 'نام خانوادگی', category: 'identity', requiredRoleLabel: 'همه نقش‌ها' },
    { key: 'displayName', label: 'نام نمایشی', category: 'identity', requiredRoleLabel: 'همه نقش‌ها' },
    { key: 'username', label: 'نام کاربری', category: 'identity', requiredRoleLabel: 'مدیر سیستم (Admin / Manager)' },
    { key: 'phoneNumber', label: 'شماره موبایل', category: 'contact', requiredRoleLabel: 'مدیر سیستم (Admin / Manager)' },
    { key: 'email', label: 'ایمیل', category: 'contact', requiredRoleLabel: 'همه نقش‌ها' },
    { key: 'nationalCode', label: 'کد ملی', category: 'identity', requiredRoleLabel: 'همه نقش‌ها' },
    { key: 'birthDate', label: 'تاریخ تولد', category: 'identity', requiredRoleLabel: 'همه نقش‌ها' },
    { key: 'avatarUrl', label: 'تصویر پروفایل', category: 'identity', requiredRoleLabel: 'همه نقش‌ها' },
    { key: 'jobTitle', label: 'سمت شغلی', category: 'organization', requiredRoleLabel: 'مدیر، مالی، انبار، تحلیلگر' },
    { key: 'department', label: 'واحد / دپارتمان', category: 'organization', requiredRoleLabel: 'مدیر، مالی، انبار، تحلیلگر' },
    { key: 'branchName', label: 'شعبه / محل خدمت', category: 'organization', requiredRoleLabel: 'مدیر، مالی، انبار' },
    { key: 'employeeCode', label: 'کد پرسنلی', category: 'organization', requiredRoleLabel: 'مدیر سیستم (Admin / Manager)' },
    { key: 'city', label: 'شهر', category: 'contact', requiredRoleLabel: 'همه نقش‌ها' },
    { key: 'address', label: 'آدرس', category: 'contact', requiredRoleLabel: 'همه نقش‌ها' },
    { key: 'emergencyContact', label: 'تماس اضطراری', category: 'contact', requiredRoleLabel: 'همه نقش‌ها' },
    { key: 'website', label: 'وب‌سایت / لینک', category: 'contact', requiredRoleLabel: 'همه نقش‌ها' },
    { key: 'description', label: 'توضیحات تکمیلی', category: 'organization', requiredRoleLabel: 'همه نقش‌ها' },
  ];

  return {
    tier,
    tierLabel,
    capabilities,
    editableFields,
    fieldReasons,
    availableLandingPages: landingOptions,
    canEditField: (key) => Boolean(editableFields[key]),
    getFieldMatrix: () =>
      FIELD_LABELS.map((item) => ({
        ...item,
        editable: editableFields[item.key],
        reason: fieldReasons[item.key],
      })),
  };
}

/**
 * Filters a profile form submission down to only the fields editable by the current user's policy,
 * preventing unauthorized read-only field mutations in client payloads.
 */
export function filterEditableProfilePayload(
  values: EditableProfileFields,
  policy: ProfilePolicy,
): Partial<EditableProfileFields> {
  const patch: Partial<EditableProfileFields> = {
    preferences: { ...values.preferences },
  };
  const keys = Object.keys(policy.editableFields) as ProfileFieldKey[];
  for (const key of keys) {
    if (policy.canEditField(key)) {
      patch[key] = values[key];
    }
  }
  return patch;
}
