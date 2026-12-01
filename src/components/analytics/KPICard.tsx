import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { motion } from "framer-motion";

interface KPICardProps {
  title: string;
  value: string | number;
  change?: number;
  changeLabel?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  trend?: "up" | "down" | "neutral";
  /** True for metrics like return rate where a downward change is positive. */
  inverseTrend?: boolean;
  className?: string;
  variant?: "default" | "primary" | "success" | "warning" | "danger";
}

const variantStyles: Record<NonNullable<KPICardProps["variant"]>, { card: string; icon: string; bar: string }> = {
  default: {
    card: "bg-card border-border/70 hover:border-primary/30",
    icon: "bg-muted text-foreground",
    bar: "from-border/60 to-transparent",
  },
  primary: {
    card: "bg-gradient-to-br from-primary/10 via-primary/5 to-card border-primary/25 hover:border-primary/45",
    icon: "bg-primary/15 text-primary",
    bar: "from-primary via-primary/60 to-transparent",
  },
  success: {
    card: "bg-gradient-to-br from-success/10 via-success/5 to-card border-success/25 hover:border-success/45",
    icon: "bg-success/15 text-success",
    bar: "from-success via-success/60 to-transparent",
  },
  warning: {
    card: "bg-gradient-to-br from-warning/10 via-warning/5 to-card border-warning/25 hover:border-warning/45",
    icon: "bg-warning/15 text-warning",
    bar: "from-warning via-warning/60 to-transparent",
  },
  danger: {
    card: "bg-gradient-to-br from-destructive/10 via-destructive/5 to-card border-destructive/25 hover:border-destructive/45",
    icon: "bg-destructive/15 text-destructive",
    bar: "from-destructive via-destructive/60 to-transparent",
  },
};

export function KPICard({
  title,
  value,
  change,
  changeLabel,
  subtitle,
  icon,
  trend = "neutral",
  inverseTrend = false,
  className,
  variant = "default",
}: KPICardProps) {
  const TrendIcon = trend === "up" ? TrendingUp : trend === "down" ? TrendingDown : Minus;

  const isGood =
    trend === "neutral"
      ? null
      : inverseTrend
      ? trend === "down"
      : trend === "up";

  const trendBadgeColor =
    isGood === true
      ? "bg-success/10 text-success border-success/20"
      : isGood === false
      ? "bg-destructive/10 text-destructive border-destructive/20"
      : "bg-muted text-muted-foreground border-border";

  const styles = variantStyles[variant];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="h-full"
    >
      <Card
        className={cn(
          "relative h-full overflow-hidden shadow-sm transition-all duration-200 hover:shadow-md",
          styles.card,
          className
        )}
      >
        <div className={cn("h-0.5 w-full bg-gradient-to-l", styles.bar)} />
        <CardContent className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="truncate text-xs font-medium text-muted-foreground">{title}</p>
              <p className="truncate text-xl font-bold tabular-nums tracking-tight sm:text-2xl">
                {value}
              </p>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {(change !== undefined || changeLabel) && (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums",
                      trendBadgeColor
                    )}
                  >
                    <TrendIcon className="h-3 w-3" />
                    <span>
                      {change !== undefined &&
                        `${change > 0 ? "+" : ""}${change.toLocaleString("fa-IR")}٪`}
                      {changeLabel && ` ${changeLabel}`}
                    </span>
                  </span>
                )}
                {subtitle && (
                  <span className="truncate text-[11px] text-muted-foreground">
                    {subtitle}
                  </span>
                )}
              </div>
            </div>
            {icon && (
              <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", styles.icon)}>
                {icon}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}
