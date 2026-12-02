import { Info } from "lucide-react";

interface BehaviorEmptyStateProps {
  endpoint: string;
  endpointAvailable: boolean;
  emptyText: string;
}

export function BehaviorEmptyState({
  endpoint,
  endpointAvailable,
  emptyText,
}: BehaviorEmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 bg-muted/20 px-6 py-10 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Info className="h-5 w-5" />
      </div>
      {!endpointAvailable ? (
        <>
          <p className="text-sm font-medium text-foreground">
            اندپوینت گزارش رفتاری در بک‌اند هنوز فعال نشده است
          </p>
          <p className="max-w-lg text-xs leading-relaxed text-muted-foreground">
            برای دریافت خودکار داده‌های رصد رفتار کاربران از فروشگاه، مسیر{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]" dir="ltr">
              {endpoint}
            </code>{" "}
            را مطابق مستند <code className="font-mono text-[11px]">docs/behavior-tracking-api.md</code> در سرور بک‌اند متصل کنید.
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      )}
    </div>
  );
}
