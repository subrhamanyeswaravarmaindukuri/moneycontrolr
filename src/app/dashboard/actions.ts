"use server";

import { revalidatePath } from "next/cache";
import { loadVerifiedBudgetContext } from "@/lib/budget-context";
import { createClient } from "@/lib/supabase/server";
import { hasConfiguredSupabaseEnv } from "@/lib/security/supabase-config";
import { budgetMutationLimiter, getUserRateKey } from "@/lib/security/rate-limit";
import { getCurrentMonthBoundsYMD } from "@/lib/date";
import type { FinancialSummary } from "@/lib/calculations/finance";
import {
  calculateRecurringOverview,
  type RecurringCycleOverview,
} from "@/lib/calculations/recurring";
import { isBudgetCycleExpired } from "@/lib/calculations/cycle-history";
import type { Budget, Transaction } from "@/types/database.types";

export interface DashboardData {
  user: {
    id: string;
    email: string;
    displayName: string;
  };
  hasBudget: boolean;
  isCycleExpired?: boolean;
  budget?: Budget;
  summary?: FinancialSummary;
  recentTransactions: Transaction[];
  recurringOverview?: RecurringCycleOverview;
  needsSpent: number;
  wantsSpent: number;
}

/**
 * Fetches and calculates all live financial metrics for Screen 02 (Dashboard).
 */
export async function getDashboardData(): Promise<DashboardData | null> {
  const ctx = await loadVerifiedBudgetContext();
  if (!ctx) return null;

  const recurringOverview =
    ctx.hasBudget && ctx.summary && ctx.recurringExpenses.length > 0
      ? calculateRecurringOverview(ctx.recurringExpenses, ctx.transactions, ctx.summary)
      : undefined;

  return {
    user: ctx.user,
    hasBudget: ctx.hasBudget,
    isCycleExpired: ctx.budget ? isBudgetCycleExpired(ctx.budget) : false,
    budget: ctx.budget,
    summary: ctx.summary,
    recentTransactions: ctx.transactions.slice(0, 5),
    recurringOverview,
    needsSpent: ctx.needsSpent,
    wantsSpent: ctx.wantsSpent,
  };
}

/**
 * Starts the current IST calendar month's budget cycle in 1 click by carrying forward
 * the user's most recent monthly allowance, money source, and 50/30/20 split targets.
 */
export async function startNewMonthFromPrevious(): Promise<{
  success?: boolean;
  error?: string;
}> {
  if (!hasConfiguredSupabaseEnv()) {
    return { error: "Budget service is temporarily unavailable." };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || !user.email_confirmed_at) {
      return { error: "Please verify your email address before creating a budget cycle." };
    }

    const budgetLimit = budgetMutationLimiter.check(getUserRateKey("budget-write", user.id));
    if (!budgetLimit.allowed) {
      return { error: "Too many budget update requests. Please wait a few minutes and try again." };
    }

    const { data: latestBudgetData } = await supabase
      .from("budgets")
      .select("*")
      .eq("user_id", user.id)
      .order("budget_start_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const latestBudget = latestBudgetData as unknown as Budget | null;
    if (!latestBudget) {
      return { error: "No previous budget baseline found. Please complete onboarding setup." };
    }

    const { startDate, endDate } = getCurrentMonthBoundsYMD();

    const { error } = await (supabase.from("budgets") as any).upsert(
      {
        user_id: user.id,
        monthly_allowance: latestBudget.monthly_allowance,
        budget_start_date: startDate,
        budget_end_date: endDate,
        needs_percentage: latestBudget.needs_percentage,
        wants_percentage: latestBudget.wants_percentage,
        savings_percentage: latestBudget.savings_percentage,
        money_source: latestBudget.money_source,
      },
      {
        onConflict: "user_id,budget_start_date,budget_end_date",
      }
    );

    if (error) {
      return { error: "Could not start new monthly cycle. Please try again." };
    }

    revalidatePath("/dashboard");
    revalidatePath("/budgets");
    revalidatePath("/budgets/summary");
    return { success: true };
  } catch {
    return { error: "Failed to create new monthly cycle. Please try again." };
  }
}
