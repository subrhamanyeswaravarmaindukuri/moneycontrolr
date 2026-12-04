"use server";

import { loadVerifiedBudgetContext } from "@/lib/budget-context";
import { createClient } from "@/lib/supabase/server";
import type { FinancialSummary } from "@/lib/calculations/finance";
import {
  calculateCategoryBreakdown,
  calculate503020Progress,
  calculateWeeklyBreakdown,
  calculateFinancialHealth,
  calculateDailySpendSeries,
  CategorySpend,
  BudgetSplits503020,
  WeeklySpendItem,
  DailySpendPoint,
  FinancialHealth,
} from "@/lib/calculations/analytics";
import {
  calculateMonthlyCycleHistory,
  type MonthlyCycleRecord,
} from "@/lib/calculations/cycle-history";
import type { Budget, Transaction } from "@/types/database.types";

export interface BudgetAnalyticsData {
  user: {
    id: string;
    email: string;
    displayName: string;
  };
  hasBudget: boolean;
  budget?: Budget;
  summary?: FinancialSummary;
  categoryBreakdown: CategorySpend[];
  splits503020?: BudgetSplits503020;
  weeklyBreakdown: WeeklySpendItem[];
  dailyBreakdown: DailySpendPoint[];
  baselineDailyLimit: number;
  cycleHistory: MonthlyCycleRecord[];
  health?: FinancialHealth;
}

/**
 * Fetches all data and calculates deep spending and budget analytics for Screen 05 and Screen 06.
 */
export async function getBudgetAnalytics(): Promise<BudgetAnalyticsData | null> {
  const ctx = await loadVerifiedBudgetContext();
  if (!ctx) return null;

  if (!ctx.hasBudget || !ctx.budget || !ctx.summary || !ctx.budgetPeriod) {
    return {
      user: ctx.user,
      hasBudget: false,
      categoryBreakdown: [],
      weeklyBreakdown: [],
      dailyBreakdown: [],
      baselineDailyLimit: 0,
      cycleHistory: [],
    };
  }

  const categoryBreakdown = calculateCategoryBreakdown(ctx.transactions);
  const splits503020 = calculate503020Progress(ctx.budget, ctx.transactions);
  const weeklyBreakdown = calculateWeeklyBreakdown(
    ctx.transactions,
    ctx.budgetPeriod.startDate,
    ctx.budgetPeriod.endDate
  );
  const baselineDailyLimit = Math.floor(
    Number(ctx.budget.monthly_allowance) / Math.max(1, ctx.budgetPeriod.totalDays)
  );
  const dailyBreakdown = calculateDailySpendSeries(
    ctx.transactions,
    ctx.budgetPeriod.startDate,
    ctx.budgetPeriod.endDate,
    baselineDailyLimit
  );
  const health = calculateFinancialHealth(ctx.budget, ctx.summary, ctx.transactions);

  // Load up to 12 billing cycles for historical comparison without changing active calculations
  let cycleHistory: MonthlyCycleRecord[] = [];
  try {
    const supabase = await createClient();
    const { data: allBudgetsData } = await supabase
      .from("budgets")
      .select("*")
      .eq("user_id", ctx.user.id)
      .order("budget_start_date", { ascending: false })
      .limit(12);

    const allBudgets = (allBudgetsData || []) as unknown as Budget[];
    if (allBudgets.length > 0) {
      const earliestStart = allBudgets.reduce(
        (min, b) => (b.budget_start_date < min ? b.budget_start_date : min),
        allBudgets[0].budget_start_date
      );
      const latestEnd = allBudgets.reduce(
        (max, b) => (b.budget_end_date > max ? b.budget_end_date : max),
        allBudgets[0].budget_end_date
      );

      const { data: historyTxData } = await supabase
        .from("transactions")
        .select("*")
        .eq("user_id", ctx.user.id)
        .gte("transaction_date", earliestStart)
        .lte("transaction_date", latestEnd);

      const historyTxs = (historyTxData || []) as unknown as Transaction[];
      cycleHistory = calculateMonthlyCycleHistory(allBudgets, historyTxs);
    }
  } catch {
    cycleHistory = calculateMonthlyCycleHistory([ctx.budget], ctx.transactions);
  }

  return {
    user: ctx.user,
    hasBudget: true,
    budget: ctx.budget,
    summary: ctx.summary,
    categoryBreakdown,
    splits503020,
    weeklyBreakdown,
    dailyBreakdown,
    baselineDailyLimit,
    cycleHistory,
    health,
  };
}
