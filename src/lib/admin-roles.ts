export const ALLOWED_ADMIN_PANEL_ROLES = ['admin', 'manager', 'accountant'] as const;

export const ADMIN_ACCESS_DENIED_MESSAGE =
  'دسترسی غیرمجاز: تنها کاربران با نقش مدیر کل، مدیر و حسابدار مجاز به ورود به پنل مدیریت هستند.';

const ALLOWED_ROLE_SET = new Set<string>(ALLOWED_ADMIN_PANEL_ROLES);

export function hasAdminPanelRole(
  roles?: readonly string[] | null,
  singleRole?: string | null,
): boolean {
  const normalizedRoles = Array.isArray(roles) ? roles : [];
  for (const role of normalizedRoles) {
    if (typeof role === 'string' && ALLOWED_ROLE_SET.has(role.trim().toLowerCase())) {
      return true;
    }
  }
  if (typeof singleRole === 'string' && ALLOWED_ROLE_SET.has(singleRole.trim().toLowerCase())) {
    return true;
  }
  return false;
}
