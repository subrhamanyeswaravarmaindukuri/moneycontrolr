import type { Budget, Transaction } from "@/types/database.types";
import { toPaise, toRupees } from "./finance.ts";
import { getTodayYMD, parseYMDToUTCDate } from "../date.ts";

export interface MonthlyCycleRecord {
  budgetId: string;
  startDate: string;
  endDate: string;
  monthlyAllowance: number;
  totalSpent: number;
  totalIncome: number;
  netPreserved: number;
  spentPct: number;
  savingsRatePct: number;
  transactionCount: number;
  status: "active" | "completed" | "upcoming";
}

/**
 * Returns true if the given budget's end date is strictly before today's IST date.
 */
export function isBudgetCycleExpired(
  budget: Pick<Budget, "budget_end_date">,
  todayOverride?: string
): boolean {
  const todayYMD =
    todayOverride && parseYMDToUTCDate(todayOverride) ? todayOverride : getTodayYMD();
  if (!parseYMDToUTCDate(budget.budget_end_date)) return false;
  return budget.budget_end_date < todayYMD;
}

/**
 * Aggregates historical and active billing cycles in integer paise so students
 * can compare monthly spending, extra income, and preserved savings across months.
 */
export function calculateMonthlyCycleHistory(
  budgets: Budget[],
  transactions: Transaction[],
  todayOverride?: string
): MonthlyCycleRecord[] {
  if (budgets.length === 0) return [];

  const todayYMD =
    todayOverride && parseYMDToUTCDate(todayOverride) ? todayOverride : getTodayYMD();

  const sortedBudgets = budgets
    .slice()
    .sort((a, b) => b.budget_start_date.localeCompare(a.budget_start_date));

  return sortedBudgets.map((b) => {
    const allowancePaise = toPaise(Number(b.monthly_allowance));
    let spentPaise = 0;
    let incomePaise = 0;
    let txCount = 0;

    for (const tx of transactions) {
      if (tx.transaction_date < b.budget_start_date || tx.transaction_date > b.budget_end_date) {
        continue;
      }
      txCount += 1;
      const amtPaise = toPaise(Number(tx.amount));
      if (tx.type === "expense") {
        spentPaise += amtPaise;
      } else if (tx.type === "income") {
        incomePaise += amtPaise;
      }
    }

    const netPreservedPaise = Math.max(0, allowancePaise + incomePaise - spentPaise);
    const totalAvailablePaise = Math.max(1, allowancePaise + incomePaise);
    const spentPct = Math.round((spentPaise / Math.max(1, allowancePaise)) * 100);
    const savingsRatePct = Math.round((netPreservedPaise / totalAvailablePaise) * 100);

    let status: MonthlyCycleRecord["status"] = "active";
    if (b.budget_end_date < todayYMD) {
      status = "completed";
    } else if (b.budget_start_date > todayYMD) {
      status = "upcoming";
    }

    return {
      budgetId: b.id,
      startDate: b.budget_start_date,
      endDate: b.budget_end_date,
      monthlyAllowance: toRupees(allowancePaise),
      totalSpent: toRupees(spentPaise),
      totalIncome: toRupees(incomePaise),
      netPreserved: toRupees(netPreservedPaise),
      spentPct,
      savingsRatePct,
      transactionCount: txCount,
      status,
    };
  });
}
