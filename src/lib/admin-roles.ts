export const ALLOWED_ADMIN_PANEL_ROLES = [
  'admin',
  'superadmin',
  'administrator',
  'manager',
  'accountant',
  'مدیر کل',
  'مدیر',
  'حسابدار',
] as const;

export const ADMIN_ACCESS_DENIED_MESSAGE =
  'دسترسی غیرمجاز: تنها کاربران با نقش مدیر کل، مدیر و حسابدار مجاز به ورود به پنل مدیریت هستند.';

const ALLOWED_ROLE_SET = new Set<string>(ALLOWED_ADMIN_PANEL_ROLES);

function normalizeRoleName(role: string): string {
  return role
    .trim()
    .toLowerCase()
    .replace(/\u064A|\u0649/g, 'ی')
    .replace(/\u0643/g, 'ک');
}

export function hasAdminPanelRole(
  roles?: readonly string[] | null,
  singleRole?: string | null,
  isAdmin?: boolean | null,
): boolean {
  if (isAdmin === true) {
    return true;
  }
  const normalizedRoles = Array.isArray(roles) ? roles : [];
  for (const role of normalizedRoles) {
    if (typeof role === 'string' && ALLOWED_ROLE_SET.has(normalizeRoleName(role))) {
      return true;
    }
  }
  if (typeof singleRole === 'string' && ALLOWED_ROLE_SET.has(normalizeRoleName(singleRole))) {
    return true;
  }
  return false;
}
