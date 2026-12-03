"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatOrdinalDay } from "@/lib/utils";
import type { RecurringCycleOverview } from "@/lib/calculations/recurring";
import { logRecurringExpenseAsTransaction } from "@/app/transactions/actions";
import {
  CalendarClock,
  CheckCircle2,
  Settings,
  ShieldCheck,
  Zap,
} from "lucide-react";

interface RecurringBillsCardProps {
  overview: RecurringCycleOverview;
}

export function RecurringBillsCard({ overview }: RecurringBillsCardProps) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (overview.bills.length === 0) {
    return null;
  }

  const paidCount = overview.bills.filter((b) => b.isPaidThisCycle).length;
  const unpaidCount = overview.bills.length - paidCount;

  const handleMarkPaid = (id: string) => {
    setError(null);
    setPendingId(id);

    startTransition(async () => {
      const result = await logRecurringExpenseAsTransaction(id);
      setPendingId(null);
      if (result.error) {
        setError(result.error);
      } else {
        router.refresh();
      }
    });
  };

  return (
    <Card variant="flat" className="p-5 sm:p-6 border-border bg-surface space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border-subtle pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-bold text-apptext uppercase tracking-wider">
              Fixed Recurring Bills Reserve
            </h3>
            <Badge variant={unpaidCount === 0 ? "success" : "neutral"} size="sm">
              {paidCount}/{overview.bills.length} Paid
            </Badge>
          </div>
          <p className="text-xs text-apptext-muted">
            Tracks monthly fixed commitments without altering your main daily spending calculation.
          </p>
        </div>

        <Link
          href="/settings"
          className="text-xs font-bold text-primary hover:underline inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Settings className="w-3.5 h-3.5" />
          Manage Bills
        </Link>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-status-dangerLight border border-status-danger/20 text-xs font-semibold text-status-danger">
          {error}
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-xl bg-background border border-border">
          <span className="text-[11px] font-bold uppercase tracking-wider text-apptext-muted block">
            Upcoming Unpaid Bills
          </span>
          <span className="text-lg font-black text-apptext">
            {formatCurrency(overview.upcomingUnpaidTotal)}
          </span>
          <span className="text-[11px] text-apptext-muted block">
            of {formatCurrency(overview.totalFixedMonthly)} monthly fixed
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-background border border-border">
          <span className="text-[11px] font-bold uppercase tracking-wider text-apptext-muted block">
            Remaining After Bills
          </span>
          <span className="text-lg font-black text-primary">
            {formatCurrency(overview.remainingAfterUpcomingBills)}
          </span>
          <span className="text-[11px] text-apptext-muted block">
            True discretionary pool left
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-primary-light/50 border border-primary/20">
          <span className="text-[11px] font-bold uppercase tracking-wider text-primary flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            After-Bills Daily Limit
          </span>
          <span className="text-lg font-black text-primary">
            {formatCurrency(overview.discretionaryDailyLimit)}
            <span className="text-xs font-semibold text-apptext-muted ml-1">/ day</span>
          </span>
          <span className="text-[11px] text-apptext-muted block">
            Recommended pace keeping bills safe
          </span>
        </div>
      </div>

      {/* Checklist */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {overview.bills.map((bill) => (
          <div
            key={bill.id}
            className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
              bill.isPaidThisCycle
                ? "bg-status-successLight/40 border-status-success/20"
                : "bg-background/70 border-border"
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs sm:text-sm font-bold text-apptext truncate">
                  {bill.name}
                </span>
                <Badge variant="neutral" size="sm">
                  {formatOrdinalDay(bill.dueDay)}
                </Badge>
              </div>
              <p className="text-[11px] text-apptext-muted mt-0.5 truncate">
                {formatCurrency(bill.amount)} • {bill.categoryName}
              </p>
            </div>

            {bill.isPaidThisCycle ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-status-success shrink-0">
                <CheckCircle2 className="w-4 h-4" />
                Paid
              </span>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleMarkPaid(bill.id)}
                disabled={isPending && pendingId === bill.id}
                isLoading={isPending && pendingId === bill.id}
                className="h-8 px-2.5 text-xs font-bold shrink-0 hover:bg-primary-light hover:text-primary hover:border-primary/40"
              >
                <Zap className="w-3.5 h-3.5 mr-1 text-primary" />
                Mark Paid
              </Button>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}
