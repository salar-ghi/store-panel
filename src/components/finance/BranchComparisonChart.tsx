import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { formatCompact } from "@/services/finance-service";
import { useFinanceBranchPerformance, FinanceOverviewFilterParams } from "@/hooks/use-finance";

interface BranchComparisonChartProps {
  filterParams?: FinanceOverviewFilterParams;
  branchName?: string;
}

export function BranchComparisonChart({ filterParams, branchName }: BranchComparisonChartProps) {
  const { data: rawData = [], isLoading } = useFinanceBranchPerformance(filterParams);
  const selectedBranchId = filterParams?.branchId;

  const data = useMemo(() => {
    if (!selectedBranchId || selectedBranchId === "all") return rawData;
    return rawData.filter((item) => item.branchId === selectedBranchId);
  }, [rawData, selectedBranchId]);

  return (
    <Card className="p-5 border-0 shadow-sm bg-gradient-to-br from-card to-muted/30">
      <div className="mb-4">
        <h3 className="font-semibold text-lg">
          {branchName ? `سود و زیان — ${branchName}` : "عملکرد شعبه‌ها"}
        </h3>
        <p className="text-xs text-muted-foreground">
          {branchName ? "مقایسه درآمد، هزینه و سود خالص شعبه انتخاب‌شده" : "مقایسه درآمد، هزینه و سود شعب"}
        </p>
      </div>
      <div className="h-72">
        {isLoading ? (
          <Skeleton className="h-full w-full" />
        ) : data.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
            داده عملکرد شعبه برای این فیلتر ثبت نشده است.
          </div>
        ) : (
          <ResponsiveContainer>
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="branchName" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11 }} />
              <YAxis stroke="hsl(var(--muted-foreground))" tickFormatter={formatCompact} tick={{ fontSize: 11 }} />
              <Tooltip
                contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 12 }}
                formatter={(v: number) => formatCompact(v)}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="income" fill="hsl(var(--success))" radius={[8, 8, 0, 0]} name="درآمد" />
              <Bar dataKey="expense" fill="hsl(var(--destructive))" radius={[8, 8, 0, 0]} name="هزینه" />
              <Bar dataKey="profit" fill="hsl(var(--primary))" radius={[8, 8, 0, 0]} name="سود" />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  );
}
