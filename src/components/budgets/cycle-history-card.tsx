import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utils";
import type { MonthlyCycleRecord } from "@/lib/calculations/cycle-history";
import { History, TrendingUp } from "lucide-react";

interface CycleHistoryCardProps {
  cycles: MonthlyCycleRecord[];
}

function formatMonthHeading(startDate: string): string {
  const parsed = new Date(`${startDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return startDate;
  return parsed.toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function CycleHistoryCard({ cycles }: CycleHistoryCardProps) {
  if (cycles.length === 0) {
    return null;
  }

  return (
    <Card variant="default" className="shadow-card">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border-subtle pb-4">
        <div>
          <CardTitle className="text-lg font-black text-apptext flex items-center gap-2">
            <History className="w-5 h-5 text-primary" />
            Monthly Cycles History
          </CardTitle>
          <p className="text-xs text-apptext-muted font-medium mt-0.5">
            Compare allowances, total spending, and preserved savings across your recorded billing cycles.
          </p>
        </div>

        <Badge variant="neutral" className="text-xs font-bold self-start sm:self-auto">
          {cycles.length} Cycle{cycles.length !== 1 ? "s" : ""} Recorded
        </Badge>
      </CardHeader>

      <CardContent className="pt-6 space-y-4">
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {cycles.map((cycle) => (
            <div
              key={cycle.budgetId}
              className={`p-4 rounded-2xl border space-y-3 transition-colors ${
                cycle.status === "active"
                  ? "bg-primary-light/35 border-primary/35"
                  : "bg-surface border-border"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-extrabold text-apptext">
                    {formatMonthHeading(cycle.startDate)}
                  </h4>
                  <p className="text-[11px] text-apptext-muted">
                    {cycle.startDate} to {cycle.endDate}
                  </p>
                </div>

                <Badge
                  variant={
                    cycle.status === "active"
                      ? "primary"
                      : cycle.status === "completed"
                        ? "success"
                        : "neutral"
                  }
                  size="sm"
                  className="capitalize"
                >
                  {cycle.status}
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs pt-1">
                <div className="p-2.5 rounded-xl bg-background border border-border-subtle">
                  <span className="text-[10px] font-bold uppercase text-apptext-muted block">
                    Allowance
                  </span>
                  <span className="font-black text-apptext">
                    {formatCurrency(cycle.monthlyAllowance)}
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-background border border-border-subtle">
                  <span className="text-[10px] font-bold uppercase text-apptext-muted block">
                    Spent ({cycle.spentPct}%)
                  </span>
                  <span className="font-black text-status-danger">
                    {formatCurrency(cycle.totalSpent)}
                  </span>
                </div>
              </div>

              <div className="w-full h-2 rounded-full bg-border-subtle overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    cycle.spentPct > 100 ? "bg-status-danger" : "bg-primary"
                  }`}
                  style={{ width: `${Math.min(100, cycle.spentPct)}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-border-subtle">
                <span className="text-apptext-muted inline-flex items-center gap-1 font-medium">
                  <TrendingUp className="w-3.5 h-3.5 text-status-success" />
                  Preserved: <strong className="text-status-success">{formatCurrency(cycle.netPreserved)}</strong>
                </span>
                <span className="font-semibold text-apptext-muted">
                  {cycle.transactionCount} txns
                </span>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
