# MoneyControlr — Improvement Log

**Baseline Established:** 2026-12-14 (Commit `5cd7325`)  
**Policy:** No production code, migrations, or environment changes are made without explicit user approval and a corresponding entry in `docs/DECISION.md`.

---

## Baseline Status
- All existing application functionality preserved untouched.
- Documentation baseline created in `docs/`:
  - `docs/PROJECT_BASELINE.md`
  - `docs/SECURITY_AUDIT.md`
  - `docs/KNOWN_ISSUES.md`
  - `docs/TESTING_REPORT.md`
  - `docs/IMPROVEMENT_LOG.md`
  - `docs/DECISION.md`

---

## Prioritized Implementation Roadmap (Awaiting User Approval)

| Priority | Decision ID | Phase | Severity | Improvement Summary | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `DEC-001` | Phase 3 (Security) | **High** | Created forward-only migration `supabase/migrations/20261215000000_harden_recurring_expenses.sql` (`PUBLIC`/`anon` revoke, least-privilege `authenticated` grants, `TO authenticated` RLS with `UPDATE WITH CHECK`, `VOLATILE SECURITY DEFINER` triggers on `recurring_expenses` + `categories`) and updated `deleteRecurringExpense` in `src/app/transactions/actions.ts`. | **Implemented Locally (Not Applied to Prod)** |
| 2 | `DEC-002` | Phase 4 (Financial Engine) | **High** | Reproduced and fixed `calculateFinancialSummary()` overspend clamping order in `src/lib/calculations/finance.ts:142-146` with 14 new assertions in `tests/finance.test.ts` (34/34 passing, 7/7 suites passing). | **Completed (Local)** |
| 3 | `DEC-003` | Phase 3 (Abuse Prevention) | **Medium** | **Step A Implemented Locally:** Preferred `x-vercel-forwarded-for` > `x-real-ip` > `x-forwarded-for` in `resolveClientIpFromHeaders`; switched `tx-write` to user-ID-only (`30/60s`) across all tx writes + `logRecurringExpenseAsTransaction`; added `categoryMutationLimiter` (`20/5m`), `recurringMutationLimiter` (`20/5m`), and `budgetMutationLimiter` (`10/5m`). **Step B deferred.** | **Step A Completed Locally (Uncommitted; Step B Deferred)** |
| 4 | `DEC-004` | Phase 5/6 (Tooling & QA) | **Medium** | Added `"typeRoots": ["./node_modules/@types"]` to `tsconfig.json` `compilerOptions` (`npx tsc --noEmit` now passes cleanly; no ESLint config added). | **Completed Locally (Uncommitted)** |
| 5 | `DEC-005` | Phase 3/6 (Auth & Scale Verification) | **Low** | Run live staging verification (read-only `pg_policies` inspection, two-account authorization test, `signup` already-confirmed anti-enumeration behavior) and verify query bounds/indexing as data scales. | Proposed |

---

## Completed Changes Log

### `2026-12-15` — `DEC-002`: Fix Overspend Clamping Order in `calculateFinancialSummary()`
- **Modified Files:** `src/lib/calculations/finance.ts`, `tests/finance.test.ts`
- **Problem Before:** `remainingBudgetPaise` was clamped with `Math.max(0, ...)` before adding `todaySpentPaise` back to reconstruct start-of-day available headroom (`budgetAtStartOfTodayPaise`), artificially inflating `todaySpendingLimit` and understating `overspentAmountToday` whenever monthly expenses exceeded `monthlyAllowance + additionalIncome`.
- **Change Made:** Computed `unclampedRemainingBudgetPaise = allowancePaise + incomePaise - expensesPaise`, clamped `remainingMonthlyBudget` from that value, and clamped `budgetAtStartOfTodayPaise = Math.max(0, unclampedRemainingBudgetPaise + todaySpentPaise)`.
- **Verified Outcome:** `tests/finance.test.ts` went from **25/34 passed (9 expected bug reproductions failed)** to **34/34 passed (100%)**; all 7 `npm test` suites and `npx tsc --noEmit --typeRoots ./node_modules/@types` pass with zero regressions. Not deployed or pushed.

### `2026-12-15` — `DEC-001`: Recurring Expenses Security & Integrity Hardening (Implemented Locally — Not Applied to Production)
- **Files Created / Modified:** `supabase/migrations/20261215000000_harden_recurring_expenses.sql` (new), `src/app/transactions/actions.ts` (`deleteRecurringExpense` only)
- **Problem Before:** `public.recurring_expenses` policies used `{public}`, lacked `UPDATE WITH CHECK`, had no DB-level category ownership/`type = 'expense'` trigger, had default `PUBLIC`/`anon` privileges plus `TRUNCATE`/`TRIGGER`/`REFERENCES` grants, `public.categories` allowed direct PostgREST `type` changes while referenced by recurring bills, and `deleteRecurringExpense` returned `{ success: true }` when zero rows matched.
- **Change Made:** Created forward-only migration revoking `PUBLIC`/`anon` privileges and `authenticated` `TRUNCATE`/`TRIGGER`/`REFERENCES`, preserving `authenticated` CRUD and `trg_recurring_updated_at`, adding `VOLATILE SECURITY DEFINER` triggers (`validate_recurring_expense_integrity` with `FOR SHARE`, `validate_category_reference_integrity` `AFTER UPDATE`), revoking direct `EXECUTE` on those functions, and scoping 4 RLS policies `TO authenticated`. Updated `deleteRecurringExpense` to verify `.select("id").maybeSingle()`.
- **Status:** Verified locally; **NOT yet applied to Supabase production**, committed, pushed, or deployed.

### `2026-12-15` — `DEC-004`: Pin `typeRoots` in `tsconfig.json` (Implemented Locally — Uncommitted)
- **Modified File:** `tsconfig.json` (`compilerOptions` only; no ESLint configuration added)
- **Problem Before:** Plain `npx tsc --noEmit` walked up to stray `C:/Users/ippvl/node_modules/@types/*` and failed with `TS6053` errors.
- **Change Made:** Added `"typeRoots": ["./node_modules/@types"]` to `compilerOptions` while preserving all existing compiler options.
- **Verified Outcome:** Plain `npx tsc --noEmit` (`exit code 0`), `npm test` (all 7 suites passed), and full-filesystem `npm run build` (`exit code 0`, `19/19` static pages) all passed. Sandboxed `npm run build` still hits external parent-directory `C:\Users\ippvl\node_modules\buffer\index.js` `EPERM`. No commit, push, or deployment has occurred.

### `2026-12-16` — `DEC-003` (Step A): Proxy IP Precedence & User-ID-Only Mutation Rate Limiting (Implemented Locally — Uncommitted; Step B Deferred)
- **Files Changed:** `src/lib/security/rate-limit.ts`, `src/lib/security/request-meta.ts`, `src/app/transactions/actions.ts`, `src/app/(auth)/actions.ts`, `src/app/dashboard/actions.ts`, `tests/auth.test.ts`
- **Problem Before:** `getClientIpRateKey()` prioritized `x-forwarded-for` (`split(",")[0]`) over `x-real-ip` and omitted `x-vercel-forwarded-for`; 7 mutation Server Actions had no rate limiters; `tx-write` used `${ip}:${user.id}` rather than user-ID-only keys.
- **Changes & Thresholds:**
  - `resolveClientIpFromHeaders`: `x-vercel-forwarded-for` -> `x-real-ip` -> `x-forwarded-for` -> `"unknown"` (preserving `getClientIpRateKey(scope, extra?)`).
  - `getUserRateKey(scope, userId)` for user-ID-only authenticated limits after `getUser()` + `email_confirmed_at`: `txMutationLimiter` (`30` / `60s`, `"tx-write"`) on `createTransaction`, `updateTransaction`, `deleteTransaction`, `logRecurringExpenseAsTransaction`; `categoryMutationLimiter` (`20` / `5m`, `"category-write"`) on `createCustomCategory`, `deleteCustomCategory`; `recurringMutationLimiter` (`20` / `5m`, `"recurring-write"`) on `createRecurringExpense`, `deleteRecurringExpense`; `budgetMutationLimiter` (`10` / `5m`, `"budget-write"`) on `saveOnboardingBudget`, `startNewMonthFromPrevious`.
- **Verified Outcome:** `npm test` (`7/7` suites), plain `npx tsc --noEmit` (`exit code 0`), and full-filesystem `npm run build` (`exit code 0`, `19/19` static pages) passed. Remaining: in-memory store stays per-instance until deferred **Step B**, and live Vercel proxy headers need post-deploy check. No DB changes, commit, push, or deployment occurred.
