import {
  toPaise,
  toRupees,
  sumRupees,
  calculateBudgetPeriod,
  calculateFinancialSummary,
} from "../src/lib/calculations/finance.ts";
import {
  addDaysYMD,
  getTodayYMD,
  parseYMDToUTCDate,
  validateTransactionDateYMD,
} from "../src/lib/date.ts";

function runTests() {
  console.log("==========================================");
  console.log("RUNNING FINANCIAL ENGINE INTEGRITY TESTS");
  console.log("==========================================");

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, testName: string) {
    total++;
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName}`);
      process.exitCode = 1;
    }
  }

  // TEST 1: Currency subunit conversion (precision test)
  const paiseVal = toPaise(100.55);
  assert(paiseVal === 10055, "toPaise(100.55) converts accurately to 10055 integer paise");
  assert(toRupees(10055) === 100.55, "toRupees(10055) converts back to 100.55");

  // Floating point precision test (0.1 + 0.2)
  const precisionA = toPaise(0.1);
  const precisionB = toPaise(0.2);
  const precisionSum = toRupees(precisionA + precisionB);
  assert(precisionSum === 0.3, "0.1 + 0.2 in integer paise strictly equals 0.3 (no IEEE-754 drift)");

  // TEST 2: Daily Allowance Base Case (Specification Example)
  // Student receives ₹30,000 for a 30-day month.
  // Day 1: Daily limit = ₹1,000. Spends: Breakfast ₹100, Lunch ₹150, Travel ₹100 = ₹350.
  // Remaining safe-to-spend = ₹650.
  const mockPeriod30Days = {
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    totalDays: 30,
    remainingDays: 30,
    currentDayIndex: 1,
  };

  const summaryDay1 = calculateFinancialSummary({
    monthlyAllowance: 30000,
    totalExpensesThisMonth: 350,
    totalIncomeThisMonth: 0,
    todaySpent: 350,
    budgetPeriod: mockPeriod30Days,
  });

  assert(summaryDay1.monthlyAllowance === 30000, "Monthly allowance is ₹30,000");
  assert(summaryDay1.todaySpendingLimit === 1000, "Initial daily limit is ₹1,000");
  assert(summaryDay1.todaySpent === 350, "Today's spent is ₹350");
  assert(summaryDay1.todayRemainingSafeToSpend === 650, "Remaining safe-to-spend is ₹650");
  assert(!summaryDay1.isOverspentToday, "User is not overspent today");

  // If user spends another ₹100 today:
  const summaryDay1Extra = calculateFinancialSummary({
    monthlyAllowance: 30000,
    totalExpensesThisMonth: 450,
    totalIncomeThisMonth: 0,
    todaySpent: 450,
    budgetPeriod: mockPeriod30Days,
  });
  assert(summaryDay1Extra.todayRemainingSafeToSpend === 550, "After spending extra ₹100, safe-to-spend is ₹550");

  // TEST 3: Dynamic Rollover to Day 2
  // After Day 1, total spent = ₹350. Remaining budget = ₹29,650.
  // Days remaining = 29.
  // Day 2 Limit = ₹29,650 / 29 = ₹1,022.41!
  const mockPeriodDay2 = {
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    totalDays: 30,
    remainingDays: 29,
    currentDayIndex: 2,
  };

  const summaryDay2 = calculateFinancialSummary({
    monthlyAllowance: 30000,
    totalExpensesThisMonth: 350, // No spending yet on Day 2
    totalIncomeThisMonth: 0,
    todaySpent: 0,
    budgetPeriod: mockPeriodDay2,
  });

  assert(
    summaryDay2.todaySpendingLimit === 1022.41,
    `Day 2 dynamic daily limit rolls over saved money: ₹${summaryDay2.todaySpendingLimit} (expected 1022.41)`
  );
  assert(summaryDay2.todayRemainingSafeToSpend === 1022.41, "Day 2 safe-to-spend starts at ₹1022.41");

  // TEST 4: Overspending Safety Guard
  // Suppose user spent ₹2,000 on Day 1 (exceeded ₹1,000 daily limit by ₹1,000).
  const summaryOverspent = calculateFinancialSummary({
    monthlyAllowance: 30000,
    totalExpensesThisMonth: 2000,
    totalIncomeThisMonth: 0,
    todaySpent: 2000,
    budgetPeriod: mockPeriod30Days,
  });

  assert(summaryOverspent.isOverspentToday, "Detects overspending when user exceeds today's limit");
  assert(summaryOverspent.overspentAmountToday === 1000, "Identifies exact overspent amount: ₹1,000");
  assert(summaryOverspent.todayRemainingSafeToSpend === 0, "Safe-to-spend clamps cleanly to ₹0 when overspent");

  // TEST 5: Multi-term paise summation & IST timezone consistency
  const exactAggregate = sumRupees([0.1, 0.2, 19.99, 0.01, 100.5]);
  assert(exactAggregate === 120.8, `sumRupees avoids float drift cleanly (got ${exactAggregate})`);

  // 18:45 UTC = 00:15 IST next day (Asia/Kolkata is UTC+5:30)
  const utcEvening = new Date("2026-11-11T18:45:00.000Z");
  assert(
    getTodayYMD(utcEvening) === "2026-11-12",
    `getTodayYMD resolves Asia/Kolkata midnight boundary accurately (got ${getTodayYMD(utcEvening)})`
  );
  assert(addDaysYMD("2026-11-12", -1) === "2026-11-11", "addDaysYMD shifts dates cleanly");
  assert(parseYMDToUTCDate("2026-02-31") === null, "Rejects nonexistent calendar date 2026-02-31");
  assert(
    validateTransactionDateYMD("2019-12-31", utcEvening).valid === false,
    "Rejects out-of-bounds historical date"
  );

  // Reversed custom dates fall back safely instead of producing negative days
  const fallbackPeriod = calculateBudgetPeriod(utcEvening, "2026-11-30", "2026-11-01");
  assert(fallbackPeriod.totalDays === 30 && fallbackPeriod.remainingDays >= 1, "Malformed/reversed budget period falls back safely");

  // TEST 6 (DEC-002 / KI-01): Overspending scenarios & edge cases
  const period10DaysLeft = {
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    totalDays: 30,
    remainingDays: 10,
    currentDayIndex: 21,
  };

  // 6a. Budget NOT exhausted before today, but total monthly budget exceeded today (KI-01 repro)
  // Start of today remaining = 10 - 9 = ₹1. Over 10 remaining days => ₹0.10/day. Spent ₹50 today => overspent ₹49.90.
  const ki01PartialBeforeToday = calculateFinancialSummary({
    monthlyAllowance: 10,
    totalExpensesThisMonth: 59, // ₹9 prior + ₹50 today
    totalIncomeThisMonth: 0,
    todaySpent: 50,
    budgetPeriod: period10DaysLeft,
  });
  assert(
    ki01PartialBeforeToday.remainingMonthlyBudget === 0,
    "KI-01 partial-before-today clamps remainingMonthlyBudget to ₹0"
  );
  assert(
    ki01PartialBeforeToday.todaySpendingLimit === 0.1,
    `KI-01 partial-before-today daily limit uses pre-today balance ₹1/10 = ₹0.10 (got ₹${ki01PartialBeforeToday.todaySpendingLimit})`
  );
  assert(
    ki01PartialBeforeToday.isOverspentToday &&
      ki01PartialBeforeToday.overspentAmountToday === 49.9,
    `KI-01 partial-before-today overspentAmountToday is ₹49.90 (got ₹${ki01PartialBeforeToday.overspentAmountToday})`
  );
  assert(
    ki01PartialBeforeToday.todayRemainingSafeToSpend === 0,
    "KI-01 partial-before-today safe-to-spend clamps to ₹0"
  );

  // 6b. Budget ALREADY exhausted before today (prior spend ₹20 on ₹10 allowance, spent ₹50 today)
  const exhaustedBeforeToday = calculateFinancialSummary({
    monthlyAllowance: 10,
    totalExpensesThisMonth: 70, // ₹20 prior + ₹50 today
    totalIncomeThisMonth: 0,
    todaySpent: 50,
    budgetPeriod: period10DaysLeft,
  });
  assert(
    exhaustedBeforeToday.todaySpendingLimit === 0,
    `Budget exhausted before today has ₹0 daily limit (got ₹${exhaustedBeforeToday.todaySpendingLimit})`
  );
  assert(
    exhaustedBeforeToday.isOverspentToday &&
      exhaustedBeforeToday.overspentAmountToday === 50,
    `Budget exhausted before today reports full ₹50 overspent today (got ₹${exhaustedBeforeToday.overspentAmountToday})`
  );
  assert(
    exhaustedBeforeToday.remainingMonthlyBudget === 0 &&
      exhaustedBeforeToday.todayRemainingSafeToSpend === 0,
    "Budget exhausted before today keeps remainingMonthlyBudget and safeToSpend at ₹0"
  );

  // 6c. Today's spending exceeds entire monthly available budget on Day 1
  const todayExceedsWholeBudget = calculateFinancialSummary({
    monthlyAllowance: 30000,
    totalExpensesThisMonth: 35000,
    totalIncomeThisMonth: 0,
    todaySpent: 35000,
    budgetPeriod: mockPeriod30Days,
  });
  assert(
    todayExceedsWholeBudget.todaySpendingLimit === 1000,
    `Spending ₹35,000 on Day 1 keeps Day 1 limit at ₹1,000, not inflated (got ₹${todayExceedsWholeBudget.todaySpendingLimit})`
  );
  assert(
    todayExceedsWholeBudget.isOverspentToday &&
      todayExceedsWholeBudget.overspentAmountToday === 34000,
    `Overspent by ₹34,000 when spending ₹35,000 against ₹1,000 Day 1 limit (got ₹${todayExceedsWholeBudget.overspentAmountToday})`
  );

  // 6d. Zero remainingDays passed to calculateFinancialSummary guards against division by zero
  const zeroRemainingDaysPeriod = {
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    totalDays: 30,
    remainingDays: 0,
    currentDayIndex: 30,
  };
  const summaryZeroDays = calculateFinancialSummary({
    monthlyAllowance: 1000,
    totalExpensesThisMonth: 1200, // ₹200 prior + ₹1,000 today
    totalIncomeThisMonth: 0,
    todaySpent: 1000,
    budgetPeriod: zeroRemainingDaysPeriod,
  });
  assert(
    summaryZeroDays.todaySpendingLimit === 800,
    `Zero remainingDays safely defaults divisor to 1 -> pre-today ₹800 (got ₹${summaryZeroDays.todaySpendingLimit})`
  );
  assert(
    summaryZeroDays.overspentAmountToday === 200,
    `Zero remainingDays overspentAmountToday is ₹200 (got ₹${summaryZeroDays.overspentAmountToday})`
  );

  // 6e. Additional income + rollover preserves positive headroom and mitigates deficit accurately
  const summaryWithIncomeRollover = calculateFinancialSummary({
    monthlyAllowance: 30000,
    totalExpensesThisMonth: 1500, // ₹1,000 prior + ₹500 today
    totalIncomeThisMonth: 5000,
    todaySpent: 500,
    budgetPeriod: mockPeriodDay2, // 29 remaining days
  });
  // Start of today = 30000 + 5000 - 1000 = 34000; floor(3400000 / 29) = 117241 paise = ₹1172.41
  assert(
    summaryWithIncomeRollover.todaySpendingLimit === 1172.41,
    `Additional income + rollover yields ₹1172.41 daily limit (got ₹${summaryWithIncomeRollover.todaySpendingLimit})`
  );
  assert(
    summaryWithIncomeRollover.remainingMonthlyBudget === 33500 &&
      summaryWithIncomeRollover.todayRemainingSafeToSpend === 672.41,
    "Additional income + rollover preserves remainingMonthlyBudget (₹33,500) and safe-to-spend (₹672.41)"
  );

  const summaryIncomeWithOverspend = calculateFinancialSummary({
    monthlyAllowance: 1000,
    totalExpensesThisMonth: 1600, // ₹900 prior + ₹700 today
    totalIncomeThisMonth: 500,
    todaySpent: 700,
    budgetPeriod: period10DaysLeft,
  });
  // Start of today = 1000 + 500 - 900 = 600; 600 / 10 = ₹60; overspent = 700 - 60 = ₹640
  assert(
    summaryIncomeWithOverspend.todaySpendingLimit === 60 &&
      summaryIncomeWithOverspend.overspentAmountToday === 640 &&
      summaryIncomeWithOverspend.remainingMonthlyBudget === 0,
    `Additional income reduces overspend daily limit to ₹60 and overspent to ₹640 (got limit ₹${summaryIncomeWithOverspend.todaySpendingLimit}, overspent ₹${summaryIncomeWithOverspend.overspentAmountToday})`
  );

  console.log("==========================================");
  console.log(`TEST RESULTS: ${passed}/${total} passed (${((passed / total) * 100).toFixed(0)}%)`);
  console.log("==========================================");
}

runTests();
