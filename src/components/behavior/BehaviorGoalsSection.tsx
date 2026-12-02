import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CheckCircle2,
  Loader2,
  Plus,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import {
  BEHAVIOR_GOAL_PRESETS,
  TEAM_OWNER_LABELS,
  evaluateBehaviorGoal,
} from "@/lib/behavior-analytics";
import {
  useBehaviorGoalMutations,
  useBehaviorGoals,
} from "@/hooks/use-behavior-analytics";
import {
  BehaviorGoalMetricKey,
  BehaviorRange,
  BehaviorSnapshotMetrics,
  GoalTeamOwner,
} from "@/types/behavior";
import { formatPersianNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

interface BehaviorGoalsSectionProps {
  metrics: BehaviorSnapshotMetrics;
  range: BehaviorRange;
  userId?: string;
  compact?: boolean;
}

const statusMeta = {
  achieved: {
    label: "محقق شده",
    badge: "bg-success/10 text-success border-success/25",
    bar: "[&>div]:bg-success",
  },
  on_track: {
    label: "در مسیر هدف",
    badge: "bg-warning/15 text-warning border-warning/30",
    bar: "[&>div]:bg-warning",
  },
  at_risk: {
    label: "نیازمند اقدام",
    badge: "bg-destructive/10 text-destructive border-destructive/25",
    bar: "[&>div]:bg-destructive",
  },
  no_data: {
    label: "بدون داده دوره",
    badge: "bg-muted text-muted-foreground border-border",
    bar: "[&>div]:bg-muted-foreground",
  },
} as const;

export function BehaviorGoalsSection({
  metrics,
  range,
  userId,
  compact = false,
}: BehaviorGoalsSectionProps) {
  const { data } = useBehaviorGoals(userId);
  const { createGoal, deleteGoal } = useBehaviorGoalMutations(userId);
  const goals = data?.goals ?? [];

  const [open, setOpen] = useState(false);
  const [selectedPresetKey, setSelectedPresetKey] =
    useState<BehaviorGoalMetricKey>("funnel_conversion_pct");
  const [title, setTitle] = useState(BEHAVIOR_GOAL_PRESETS[0].label);
  const [targetValue, setTargetValue] = useState(
    String(BEHAVIOR_GOAL_PRESETS[0].defaultTarget)
  );
  const [teamOwner, setTeamOwner] = useState<GoalTeamOwner>(
    BEHAVIOR_GOAL_PRESETS[0].teamOwner
  );
  const [notes, setNotes] = useState("");

  const activePreset =
    BEHAVIOR_GOAL_PRESETS.find((p) => p.key === selectedPresetKey) ??
    BEHAVIOR_GOAL_PRESETS[0];

  const handlePresetChange = (key: BehaviorGoalMetricKey) => {
    setSelectedPresetKey(key);
    const preset = BEHAVIOR_GOAL_PRESETS.find((p) => p.key === key);
    if (preset) {
      setTitle(preset.label);
      setTargetValue(String(preset.defaultTarget));
      setTeamOwner(preset.teamOwner);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericTarget = Number(targetValue);
    if (!title.trim() || !Number.isFinite(numericTarget) || numericTarget <= 0) {
      toast.error("عنوان و مقدار هدف معتبر وارد کنید");
      return;
    }

    try {
      await createGoal.mutateAsync({
        title: title.trim(),
        metricKey: selectedPresetKey,
        targetValue: numericTarget,
        unit: activePreset.unit,
        direction: activePreset.direction,
        range,
        teamOwner,
        userId,
        notes: notes.trim() || undefined,
      });
      toast.success("هدف رفتاری جدید ثبت شد");
      setOpen(false);
      setNotes("");
    } catch {
      toast.error("خطا در ثبت هدف رفتاری");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteGoal.mutateAsync(id);
      toast.success("هدف حذف شد");
    } catch {
      toast.error("خطا در حذف هدف");
    }
  };

  return (
    <>
      <Card className="border-border/70 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Target className="h-4 w-4" />
              </span>
              <div>
                <CardTitle className="text-base">
                  {userId ? "اهداف و شاخص‌های رفتاری کاربر" : "KPI و هدف‌گذاری رفتاری تیم‌ها"}
                </CardTitle>
                <CardDescription className="text-xs">
                  تعیین تارگت‌های قیف فروش، سرعت، جستجو و نرخ تبدیل بر مبنای رفتار واقعی کاربران
                </CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {data && !data.persistedOnServer && (
                <Badge variant="outline" className="text-[10px] text-muted-foreground">
                  ذخیره محلی (تا اتصال /api/behavior/goals)
                </Badge>
              )}
              <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => setOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                تعیین هدف جدید
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {goals.length === 0 ? (
            <div className="rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">
              هنوز هدفی تعریف نشده است. با دکمه «تعیین هدف جدید» اولین KPI رفتاری را اضافه کنید.
            </div>
          ) : (
            <div className={cn("grid gap-3", compact ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-4")}>
              {goals.map((goal) => {
                const evaluation = evaluateBehaviorGoal(goal, metrics);
                const meta = statusMeta[evaluation.status];
                const formatVal = (v: number) =>
                  goal.unit === "ms"
                    ? `${formatPersianNumber(Math.round(v))} ms`
                    : `${v.toLocaleString("fa-IR", { maximumFractionDigits: 1 })}${goal.unit}`;

                return (
                  <div
                    key={goal.id}
                    className="group relative flex flex-col justify-between rounded-xl border border-border/70 bg-card p-3.5 transition-colors hover:border-primary/40"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <Badge variant="outline" className={cn("text-[10px]", meta.badge)}>
                          {evaluation.status === "achieved" && (
                            <CheckCircle2 className="ml-1 h-3 w-3" />
                          )}
                          {meta.label}
                        </Badge>
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-muted-foreground">
                            {TEAM_OWNER_LABELS[goal.teamOwner]}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDelete(goal.id)}
                            className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100"
                            aria-label="حذف هدف"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <h4 className="text-xs font-semibold leading-snug text-foreground line-clamp-2">
                        {goal.title}
                      </h4>

                      <div className="flex items-baseline justify-between text-xs tabular-nums">
                        <span className="font-bold text-foreground">
                          {evaluation.actualValue === null
                            ? "—"
                            : formatVal(evaluation.actualValue)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                          {goal.direction === "lower_better" ? (
                            <TrendingDown className="h-3 w-3" />
                          ) : (
                            <TrendingUp className="h-3 w-3" />
                          )}
                          هدف: {formatVal(goal.targetValue)}
                        </span>
                      </div>
                    </div>

                    <div className="mt-2.5 space-y-1">
                      <Progress
                        value={evaluation.progressPct}
                        className={cn("h-1.5", meta.bar)}
                      />
                      <div className="flex items-center justify-between text-[10px] text-muted-foreground tabular-nums">
                        <span>{formatPersianNumber(evaluation.progressPct)}٪ پیشرفت</span>
                        <span>بازه {goal.range}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle>تعیین هدف و KPI رفتاری جدید</DialogTitle>
            <DialogDescription>
              یک شاخص رفتاری انتخاب کنید و مقدار هدف تیم بازاریابی، فروش یا محصول را مشخص نمایید.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label>شاخص مبنا</Label>
              <Select
                value={selectedPresetKey}
                onValueChange={(v) => handlePresetChange(v as BehaviorGoalMetricKey)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BEHAVIOR_GOAL_PRESETS.map((preset) => (
                    <SelectItem key={preset.key} value={preset.key}>
                      {preset.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">{activePreset.description}</p>
            </div>

            <div className="space-y-1.5">
              <Label>عنوان هدف</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>
                  مقدار هدف ({activePreset.direction === "lower_better" ? "حداکثر" : "حداقل"} •{" "}
                  {activePreset.unit})
                </Label>
                <Input
                  type="number"
                  step="any"
                  dir="ltr"
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label>تیم مسئول</Label>
                <Select
                  value={teamOwner}
                  onValueChange={(v) => setTeamOwner(v as GoalTeamOwner)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="marketing">تیم بازاریابی</SelectItem>
                    <SelectItem value="seller">تیم فروش و تامین</SelectItem>
                    <SelectItem value="product">تیم محصول و فنی</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>یادداشت اجرایی (اختیاری)</Label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثال: اصلاح پیام خطای کدپستی در موبایل"
                className="min-h-[70px] resize-none"
              />
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" disabled={createGoal.isPending}>
                {createGoal.isPending && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
                ذخیره هدف
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
