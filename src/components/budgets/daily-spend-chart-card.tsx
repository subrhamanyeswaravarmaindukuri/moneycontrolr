"use client";

import { useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utils";
import { toPaise, toRupees } from "@/lib/calculations/finance";
import type { DailySpendPoint } from "@/lib/calculations/analytics";
import { BarChart3 } from "lucide-react";

interface DailySpendChartCardProps {
  days: DailySpendPoint[];
  baselineDailyLimit: number;
}

export function DailySpendChartCard({
  days,
  baselineDailyLimit,
}: DailySpendChartCardProps) {
  const defaultFocus =
    days.find((d) => d.isToday) ||
    days.filter((d) => d.totalSpent > 0).slice(-1)[0] ||
    days[0] ||
    null;

  const [focusedDate, setFocusedDate] = useState<string | null>(defaultFocus?.date ?? null);

  if (days.length === 0) {
    return null;
  }

  const maxSpend = Math.max(
    baselineDailyLimit,
    ...days.map((d) => d.totalSpent),
    1
  );
  const chartScaleMax = maxSpend * 1.12;
  const baselinePct = Math.min(100, (baselineDailyLimit / chartScaleMax) * 100);

  const activeSpendDays = days.filter((d) => d.totalSpent > 0).length;
  const peakDay = days.reduce(
    (best, cur) => (cur.totalSpent > best.totalSpent ? cur : best),
    days[0]
  );

  const focusedPoint = days.find((d) => d.date === focusedDate) || defaultFocus;

  return (
    <Card variant="default" className="shadow-card">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border-subtle pb-4">
        <div>
          <CardTitle className="text-lg font-black text-apptext flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-primary" />
            Daily Spending vs. Baseline Limit
          </CardTitle>
          <p className="text-xs text-apptext-muted font-medium mt-0.5">
            Tap or hover any day to inspect daily expenses against your {formatCurrency(baselineDailyLimit)}/day baseline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="neutral" className="text-xs font-bold">
            {activeSpendDays} Active Day{activeSpendDays !== 1 ? "s" : ""}
          </Badge>
          {peakDay.totalSpent > 0 && (
            <Badge variant="warning" className="text-xs font-bold">
              Peak: {formatCurrency(peakDay.totalSpent)} (Day {peakDay.dayNumber})
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="pt-6 space-y-5">
        {/* Selected Day Readout */}
        {focusedPoint && (
          <div className="p-3.5 rounded-xl bg-background border border-border flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-apptext">{focusedPoint.date}</span>
              {focusedPoint.isToday && (
                <Badge variant="primary" size="sm">
                  Today
                </Badge>
              )}
              <span className="text-apptext-muted">
                ({focusedPoint.transactionCount} expense{focusedPoint.transactionCount !== 1 ? "s" : ""})
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className="font-black text-sm text-apptext">
                {formatCurrency(focusedPoint.totalSpent)}
              </span>
              {baselineDailyLimit > 0 && (
                <span
                  className={`font-bold ${
                    focusedPoint.isOverBaseline ? "text-status-danger" : "text-status-success"
                  }`}
                >
                  {focusedPoint.isOverBaseline
                    ? `+${formatCurrency(toRupees(toPaise(focusedPoint.totalSpent) - toPaise(baselineDailyLimit)))} over baseline`
                    : `${formatCurrency(toRupees(toPaise(baselineDailyLimit) - toPaise(focusedPoint.totalSpent)))} under baseline`}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Responsive Bar Chart */}
        <div className="overflow-x-auto pb-2">
          <div className="min-w-[540px] relative h-48 pt-4 flex items-end gap-1.5 border-b border-border px-1">
            {/* Baseline Daily Limit Dashed Guide */}
            {baselineDailyLimit > 0 && (
              <div
                className="absolute left-0 right-0 border-t-2 border-dashed border-primary/50 pointer-events-none z-10 flex justify-end"
                style={{ bottom: `${baselinePct}%` }}
              >
                <span className="-mt-5 mr-1 px-1.5 py-0.5 rounded bg-surface/90 text-[10px] font-bold text-primary border border-primary/20">
                  Baseline {formatCurrency(baselineDailyLimit)}
                </span>
              </div>
            )}

            {days.map((point) => {
              const barHeightPct =
                point.totalSpent > 0
                  ? Math.max(4, Math.min(100, (point.totalSpent / chartScaleMax) * 100))
                  : 2;
              const isSelected = focusedPoint?.date === point.date;

              let barColorClass = "bg-border-subtle";
              if (point.totalSpent > 0) {
                barColorClass = point.isOverBaseline ? "bg-status-danger" : "bg-primary";
              } else if (point.isToday) {
                barColorClass = "bg-primary/40";
              }

              return (
                <button
                  key={point.date}
                  type="button"
                  onClick={() => setFocusedDate(point.date)}
                  onMouseEnter={() => setFocusedDate(point.date)}
                  aria-label={`${point.date}: ${formatCurrency(point.totalSpent)}`}
                  className="flex-1 h-full flex flex-col items-center justify-end group focus:outline-none"
                >
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      className={`w-full max-w-[16px] rounded-t-md transition-all duration-200 ${barColorClass} ${
                        isSelected ? "ring-2 ring-primary ring-offset-1 ring-offset-surface opacity-100" : "opacity-85 group-hover:opacity-100"
                      } ${point.isFuture && point.totalSpent === 0 ? "opacity-35" : ""}`}
                      style={{ height: `${barHeightPct}%` }}
                    />
                  </div>
                  <span
                    className={`mt-1.5 text-[10px] font-semibold ${
                      point.isToday
                        ? "text-primary font-extrabold"
                        : isSelected
                          ? "text-apptext font-bold"
                          : "text-apptext-light"
                    }`}
                  >
                    {point.dayNumber}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-apptext-muted">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-primary inline-block" />
              Within daily baseline
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-status-danger inline-block" />
              Above daily baseline
            </span>
          </div>
          <span>Day of cycle (1 – {days.length})</span>
        </div>
      </CardContent>
    </Card>
  );
}
