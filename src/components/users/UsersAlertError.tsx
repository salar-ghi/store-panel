import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { parseApiError } from "@/lib/notify-error";
import { AlertCircle, RefreshCw, ShieldAlert } from "lucide-react";

interface UsersAlertErrorProps {
  error: unknown;
  fallbackTitle?: string;
  onRetry?: () => void;
}

export function UsersAlertError({
  error,
  fallbackTitle = "خطا در بارگذاری اطلاعات",
  onRetry,
}: UsersAlertErrorProps) {
  const parsed = parseApiError(error, fallbackTitle);

  return (
    <Alert
      variant={parsed.isForbidden ? "default" : "destructive"}
      className={
        parsed.isForbidden
          ? "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200"
          : undefined
      }
      dir="rtl"
    >
      {parsed.isForbidden ? (
        <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
      ) : (
        <AlertCircle className="h-4 w-4" />
      )}
      <AlertTitle className="flex flex-wrap items-center gap-2">
        <span>{parsed.isForbidden ? "عدم دسترسی به این بخش (۴۰۳)" : fallbackTitle}</span>
        {parsed.missingPermission && (
          <Badge variant="outline" className="font-mono text-[11px]" dir="ltr">
            {parsed.missingPermission}
          </Badge>
        )}
      </AlertTitle>
      <AlertDescription className="mt-2 space-y-2 text-xs leading-relaxed">
        <p>{parsed.userMessage}</p>
        {parsed.isForbidden && (
          <p className="text-muted-foreground">
            این خطا از سوی سرور (بک‌اند) اعمال شده است؛ نقش یا دسترسی‌های ثبت‌شده برای حساب شما در پایگاه‌داده فاقد مجوز لازم است.
            پس از تخصیص مجوزهای کاتالوگ در بک‌اند، یک‌بار از حساب خارج شده و مجدداً وارد شوید.
          </p>
        )}
        {onRetry && (
          <div className="pt-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onRetry}
              className="h-8 gap-1.5 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              تلاش مجدد
            </Button>
          </div>
        )}
      </AlertDescription>
    </Alert>
  );
}
