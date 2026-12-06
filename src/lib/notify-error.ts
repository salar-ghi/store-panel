import { toast } from 'sonner';
import { persianNotification } from './notification-message';
import { isCatalogPermissionKey, permissionLabel } from './access';

let lastToastTime = 0;
let lastToastMessage = '';

export interface ParsedApiError {
  status?: number;
  errorCode?: string;
  rawMessage: string;
  missingPermission?: string;
  missingPermissionLabel?: string;
  isForbidden: boolean;
  isUnauthorized: boolean;
  isNotFound: boolean;
  userMessage: string;
}

export function extractMissingPermission(message?: string | null): string | undefined {
  if (!message || typeof message !== 'string') return undefined;
  const match = message.match(/missing required permission\s+['"]?([a-z0-9_.-]+)['"]?/i);
  return match?.[1];
}

function extractValidationDetail(errors: unknown): string | undefined {
  if (Array.isArray(errors)) {
    const first = errors.find((item) => typeof item === 'string' && item.trim());
    return typeof first === 'string' ? first.trim() : undefined;
  }
  if (errors && typeof errors === 'object') {
    for (const val of Object.values(errors as Record<string, unknown>)) {
      if (Array.isArray(val)) {
        const first = val.find((item) => typeof item === 'string' && item.trim());
        if (typeof first === 'string') return first.trim();
      } else if (typeof val === 'string' && val.trim()) {
        return val.trim();
      }
    }
  }
  return undefined;
}

export function parseApiError(error: unknown, fallbackMessage = 'خطا در ارتباط با سرور'): ParsedApiError {
  const err = error as {
    response?: {
      status?: number;
      data?: {
        statusCode?: number;
        errorCode?: string;
        message?: string;
        title?: string;
        errors?: unknown;
      };
    };
    message?: string;
  };

  const data = err?.response?.data;
  const status = err?.response?.status ?? (typeof data?.statusCode === 'number' ? data.statusCode : undefined);
  const errorCode = typeof data?.errorCode === 'string' ? data.errorCode : undefined;
  const validationDetail = extractValidationDetail(data?.errors);
  const rawMessage =
    data?.message ||
    validationDetail ||
    data?.title ||
    err?.message ||
    (status ? `HTTP ${status}` : fallbackMessage);

  const missingPermission = extractMissingPermission(rawMessage);
  const missingPermissionLabel = missingPermission
    ? isCatalogPermissionKey(missingPermission)
      ? permissionLabel(missingPermission)
      : missingPermission
    : undefined;

  const isForbidden = status === 403 || errorCode?.toLowerCase() === 'forbidden' || Boolean(missingPermission);
  const isUnauthorized = status === 401 || errorCode?.toLowerCase() === 'unauthorized';
  const isNotFound = status === 404 || errorCode?.toLowerCase() === 'not_found';

  let userMessage: string;
  if (missingPermission) {
    const labelPart =
      missingPermissionLabel && missingPermissionLabel !== missingPermission
        ? `«${missingPermissionLabel}» (${missingPermission})`
        : `«${missingPermission}»`;
    userMessage = `دسترسی مجاز نیست؛ مجوز ${labelPart} برای حساب کاربری شما فعال نیست`;
  } else if (isForbidden) {
    userMessage = persianNotification(rawMessage, 'شما اجازه دسترسی یا انجام این عملیات را ندارید');
  } else {
    userMessage = persianNotification(rawMessage, fallbackMessage);
  }

  return {
    status,
    errorCode,
    rawMessage,
    missingPermission,
    missingPermissionLabel,
    isForbidden,
    isUnauthorized,
    isNotFound,
    userMessage,
  };
}

export function notifyApiError(error: unknown, fallbackMessage = 'خطا در ارتباط با سرور') {
  const parsed = parseApiError(error, fallbackMessage);

  // Throttle toasts within 2 seconds for the same message
  const now = Date.now();
  if (now - lastToastTime < 2000 && lastToastMessage === parsed.userMessage) {
    return;
  }

  lastToastTime = now;
  lastToastMessage = parsed.userMessage;

  toast.error(parsed.userMessage, {
    id: `api-err-${parsed.userMessage}`,
  });
}
