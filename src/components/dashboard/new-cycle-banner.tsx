"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import { startNewMonthFromPrevious } from "@/app/dashboard/actions";
import { ArrowRight, CalendarPlus, RefreshCw, SlidersHorizontal } from "lucide-react";

interface NewCycleBannerProps {
  previousEndDate: string;
  previousAllowance: number;
}

export function NewCycleBanner({
  previousEndDate,
  previousAllowance,
}: NewCycleBannerProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleStartNewMonth = () => {
    setError(null);
    startTransition(async () => {
      const res = await startNewMonthFromPrevious();
      if (res.error) {
        setError(res.error);
      } else {
        router.refresh();
      }
    });
  };

  return (
    <Card
      variant="flat"
      className="p-5 sm:p-6 border-primary/35 bg-primary-light/45 shadow-card space-y-3"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary text-white flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
            <CalendarPlus className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm sm:text-base font-extrabold text-apptext">
              Your previous budget cycle ended on {previousEndDate}
            </h2>
            <p className="text-xs sm:text-sm text-apptext-muted leading-relaxed">
              Start this month&apos;s fresh cycle in 1 click using your{" "}
              <strong className="text-apptext">{formatCurrency(previousAllowance)}</strong>{" "}
              allowance baseline, or customize a new budget.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            type="button"
            size="md"
            onClick={handleStartNewMonth}
            isLoading={isPending}
            className="font-bold text-xs sm:text-sm shadow-sm"
          >
            <RefreshCw className="w-4 h-4 mr-1.5" />
            Start This Month ({formatCurrency(previousAllowance)})
          </Button>

          <Link href="/onboarding">
            <Button
              type="button"
              variant="outline"
              size="md"
              disabled={isPending}
              className="font-bold text-xs sm:text-sm bg-surface"
            >
              <SlidersHorizontal className="w-4 h-4 mr-1.5" />
              Adjust Budget
              <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </Link>
        </div>
      </div>

      {error && (
        <p className="text-xs font-semibold text-status-danger bg-status-dangerLight px-3 py-2 rounded-lg border border-status-danger/20">
          {error}
        </p>
      )}
    </Card>
  );
}
