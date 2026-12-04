import assert from "node:assert";
import {
  classifyCategory,
  calculateCategoryBreakdown,
  calculate503020Progress,
  calculateWeeklyBreakdown,
  calculateFinancialHealth,
  calculateDailySpendSeries,
} from "../src/lib/calculations/analytics.ts";
import { calculateBudgetPeriod, calculateFinancialSummary } from "../src/lib/calculations/finance.ts";
import {
  calculateMonthlyCycleHistory,
  isBudgetCycleExpired,
} from "../src/lib/calculations/cycle-history.ts";
import type { Budget, Transaction } from "../src/types/database.types.ts";

console.log("==========================================");
console.log("RUNNING ANALYTICS ENGINE INTEGRITY TESTS");
console.log("==========================================");

// 1. Classification
assert.strictEqual(classifyCategory("Food & Drink"), "needs");
assert.strictEqual(classifyCategory("College Tuition Fee"), "needs");
assert.strictEqual(classifyCategory("Bus Pass"), "needs");
assert.strictEqual(classifyCategory("Shopping"), "wants");
assert.strictEqual(classifyCategory("Gaming / Entertainment"), "wants");
console.log("[PASS] Category classification accurately maps Needs vs. Wants");

// Sample mock transactions
const mockTransactions: Transaction[] = [
  {
    id: "tx-1",
    user_id: "u-1",
    category_id: "c-food",
    amount: 1000,
    type: "expense",
    payment_source: "upi",
    transaction_date: "2026-11-03",
    note: "Mess fees",
    created_at: "2026-11-03T10:00:00Z",
    updated_at: "2026-11-03T10:00:00Z",
    category: {
      id: "c-food",
      user_id: null,
      name: "Food & Drink",
      type: "expense",
      icon: "Utensils",
      color: "#145C43",
      created_at: "",
    },
  },
  {
    id: "tx-2",
    user_id: "u-1",
    category_id: "c-shop",
    amount: 500,
    type: "expense",
    payment_source: "card",
    transaction_date: "2026-11-10",
    note: "New headphones",
    created_at: "2026-11-10T14:00:00Z",
    updated_at: "2026-11-10T14:00:00Z",
    category: {
      id: "c-shop",
      user_id: null,
      name: "Shopping",
      type: "expense",
      icon: "ShoppingBag",
      color: "#0E7490",
      created_at: "",
    },
  },
  {
    id: "tx-3",
    user_id: "u-1",
    category_id: "c-travel",
    amount: 500,
    type: "expense",
    payment_source: "cash",
    transaction_date: "2026-11-18",
    note: "Metro recharge",
    created_at: "2026-11-18T09:00:00Z",
    updated_at: "2026-11-18T09:00:00Z",
    category: {
      id: "c-travel",
      user_id: null,
      name: "Travel",
      type: "expense",
      icon: "Bus",
      color: "#B45309",
      created_at: "",
    },
  },
];

const mockBudget: Budget = {
  id: "b-1",
  user_id: "u-1",
  monthly_allowance: 10000,
  budget_start_date: "2026-11-01",
  budget_end_date: "2026-11-30",
  needs_percentage: 50,
  wants_percentage: 30,
  savings_percentage: 20,
  money_source: "parental_allowance",
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

// 2. Category Breakdown
const breakdown = calculateCategoryBreakdown(mockTransactions);
assert.strictEqual(breakdown.length, 3);
assert.strictEqual(breakdown[0].categoryName, "Food & Drink");
assert.strictEqual(breakdown[0].totalSpent, 1000);
assert.strictEqual(breakdown[0].percentageOfTotal, 50.0);
console.log("[PASS] Category breakdown ranks top spending and percentages accurately");

// 3. 50/30/20 Progress
const progress503020 = calculate503020Progress(mockBudget, mockTransactions);
assert.strictEqual(progress503020.needs.targetAmount, 5000); // 50% of 10000
assert.strictEqual(progress503020.needs.actualAmount, 1500); // 1000 (food) + 500 (travel)
assert.strictEqual(progress503020.needs.isOverBudget, false);
assert.strictEqual(progress503020.wants.targetAmount, 3000); // 30% of 10000
assert.strictEqual(progress503020.wants.actualAmount, 500); // 500 (shopping)
assert.strictEqual(progress503020.savings.targetAmount, 2000); // 20% of 10000
assert.strictEqual(progress503020.savings.currentSaved, 8000); // 10000 - 2000
console.log("[PASS] 50/30/20 progress accurately compares actual vs targets");

// 4. Weekly Breakdown
const weeks = calculateWeeklyBreakdown(mockTransactions, "2026-11-01", "2026-11-30");
assert.strictEqual(weeks.length, 4);
assert.strictEqual(weeks[0].totalSpent, 1000); // Nov 3 in Week 1
assert.strictEqual(weeks[1].totalSpent, 500);  // Nov 10 in Week 2
assert.strictEqual(weeks[2].totalSpent, 500);  // Nov 18 in Week 3
console.log("[PASS] Weekly breakdown groups transactions into 7-day windows");

// 5. Financial Health
const period = calculateBudgetPeriod(new Date("2026-11-10"), "2026-11-01", "2026-11-30");
const summary = calculateFinancialSummary({
  monthlyAllowance: 10000,
  totalExpensesThisMonth: 2000,
  totalIncomeThisMonth: 0,
  todaySpent: 0,
  budgetPeriod: period,
});

const health = calculateFinancialHealth(mockBudget, summary, mockTransactions);
assert(health.score >= 70, "Health score should be healthy for disciplined spending");
assert(health.insights.length >= 2, "Should produce at least 2 actionable insights");
console.log(`[PASS] Financial health engine computed score: ${health.score} (${health.rating})`);

// 6. Daily Spend Series
const dailySeries = calculateDailySpendSeries(
  mockTransactions,
  "2026-11-01",
  "2026-11-30",
  333,
  "2026-11-10"
);
assert.strictEqual(dailySeries.length, 30);
const nov3 = dailySeries.find((d) => d.date === "2026-11-03");
const nov10 = dailySeries.find((d) => d.date === "2026-11-10");
const nov18 = dailySeries.find((d) => d.date === "2026-11-18");
assert.ok(nov3 && nov10 && nov18);
assert.strictEqual(nov3.totalSpent, 1000);
assert.strictEqual(nov3.isOverBaseline, true);
assert.strictEqual(nov10.isToday, true);
assert.strictEqual(nov10.totalSpent, 500);
assert.strictEqual(nov18.isFuture, true);
console.log("[PASS] Daily spend series aggregates integer-paise daily pacing cleanly");

// 7. Monthly Cycle History & Expiry Detection
const expiredBudget: Budget = {
  ...mockBudget,
  id: "b-nov",
  budget_start_date: "2026-11-01",
  budget_end_date: "2026-11-30",
};
const activeBudget: Budget = {
  ...mockBudget,
  id: "b-dec",
  monthly_allowance: 12000,
  budget_start_date: "2026-12-01",
  budget_end_date: "2026-12-31",
};
assert.strictEqual(isBudgetCycleExpired(expiredBudget, "2026-12-04"), true);
assert.strictEqual(isBudgetCycleExpired(activeBudget, "2026-12-04"), false);

const history = calculateMonthlyCycleHistory(
  [expiredBudget, activeBudget],
  [
    ...mockTransactions,
    {
      id: "tx-dec-1",
      user_id: "user-1",
      category_id: "cat-food",
      amount: 1200,
      type: "expense",
      payment_source: "upi",
      transaction_date: "2026-12-02",
      note: "Mess",
      created_at: "",
      updated_at: "",
    },
  ],
  "2026-12-04"
);
assert.strictEqual(history.length, 2);
assert.strictEqual(history[0].budgetId, "b-dec");
assert.strictEqual(history[0].status, "active");
assert.strictEqual(history[0].totalSpent, 1200);
assert.strictEqual(history[0].netPreserved, 10800);
assert.strictEqual(history[1].budgetId, "b-nov");
assert.strictEqual(history[1].status, "completed");
assert.strictEqual(history[1].totalSpent, 2000);
assert.strictEqual(history[1].netPreserved, 8000);
console.log("[PASS] Monthly cycle history & expiry detection verified");

console.log("==========================================");
console.log("ALL ANALYTICS TESTS PASSED (100%)");
console.log("==========================================");
