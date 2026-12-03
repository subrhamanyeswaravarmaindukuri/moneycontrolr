import type { RecurringExpense, Transaction } from "@/types/database.types";
import { type FinancialSummary, toPaise, toRupees } from "./finance.ts";

export interface RecurringBillStatus {
  id: string;
  name: string;
  amount: number;
  dueDay: number;
  paymentSource: RecurringExpense["payment_source"];
  categoryName: string;
  isPaidThisCycle: boolean;
}

export interface RecurringCycleOverview {
  bills: RecurringBillStatus[];
  totalFixedMonthly: number;
  paidThisCycleTotal: number;
  upcomingUnpaidTotal: number;
  remainingAfterUpcomingBills: number;
  discretionaryDailyLimit: number;
}

/**
 * Computes fixed monthly bill status for the current billing cycle in integer paise.
 * Recognizes bills as paid if an expense transaction in the cycle matches `[Recurring Bill] <name>`
 * or shares the same category and exact integer-paise amount (one transaction matches at most one bill).
 */
export function calculateRecurringOverview(
  recurringExpenses: RecurringExpense[],
  cycleTransactions: Transaction[],
  summary: FinancialSummary
): RecurringCycleOverview {
  const activeBills = recurringExpenses
    .filter((rec) => rec.is_active)
    .slice()
    .sort((a, b) => a.due_day - b.due_day);

  if (activeBills.length === 0) {
    return {
      bills: [],
      totalFixedMonthly: 0,
      paidThisCycleTotal: 0,
      upcomingUnpaidTotal: 0,
      remainingAfterUpcomingBills: summary.remainingMonthlyBudget,
      discretionaryDailyLimit: summary.todaySpendingLimit,
    };
  }

  const expenseTxs = cycleTransactions.filter((tx) => tx.type === "expense");
  const consumedTxIds = new Set<string>();

  let totalFixedPaise = 0;
  let paidPaise = 0;
  let unpaidPaise = 0;

  const bills: RecurringBillStatus[] = activeBills.map((rec) => {
    const recPaise = toPaise(Number(rec.amount));
    const expectedTag = `[Recurring Bill] ${rec.name}`.toLowerCase();

    let matchedTx = expenseTxs.find(
      (tx) => !consumedTxIds.has(tx.id) && (tx.note?.trim().toLowerCase() === expectedTag)
    );

    if (!matchedTx) {
      matchedTx = expenseTxs.find(
        (tx) =>
          !consumedTxIds.has(tx.id) &&
          tx.category_id === rec.category_id &&
          toPaise(Number(tx.amount)) === recPaise
      );
    }

    const isPaidThisCycle = Boolean(matchedTx);
    if (matchedTx) {
      consumedTxIds.add(matchedTx.id);
      paidPaise += recPaise;
    } else {
      unpaidPaise += recPaise;
    }

    totalFixedPaise += recPaise;

    return {
      id: rec.id,
      name: rec.name,
      amount: toRupees(recPaise),
      dueDay: rec.due_day,
      paymentSource: rec.payment_source,
      categoryName: rec.category?.name || "Fixed Bill",
      isPaidThisCycle,
    };
  });

  const remainingMonthlyPaise = toPaise(summary.remainingMonthlyBudget);
  const remainingAfterUpcomingPaise = Math.max(0, remainingMonthlyPaise - unpaidPaise);
  const safeRemainingDays = Math.max(1, summary.budgetPeriod.remainingDays);
  const discretionaryDailyLimitPaise = Math.floor(remainingAfterUpcomingPaise / safeRemainingDays);

  return {
    bills,
    totalFixedMonthly: toRupees(totalFixedPaise),
    paidThisCycleTotal: toRupees(paidPaise),
    upcomingUnpaidTotal: toRupees(unpaidPaise),
    remainingAfterUpcomingBills: toRupees(remainingAfterUpcomingPaise),
    discretionaryDailyLimit: toRupees(discretionaryDailyLimitPaise),
  };
}
