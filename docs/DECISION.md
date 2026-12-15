# MoneyControlr — Decision Register

This register records every significant architectural, database, security, financial, and tooling decision under the Production-Safe Code Improvement Master Plan.  
Historical ADRs (`ADR 0001` through `ADR 0017`) remain preserved untouched in `decisions.md` at the repository root.

---

## `DEC-001` — Harden `public.recurring_expenses` Database Integrity, RLS Policies & Delete Ownership Check

1. **Decision ID:** `DEC-001`
2. **Date:** 2026-12-14
3. **Area of the application:** Database Security & RLS (`public.recurring_expenses`), Recurring Expenses Server Actions
4. **Existing implementation:** `supabase/migrations/20261117000000_recurring_expenses.sql` creates `public.recurring_expenses` and 4 RLS policies (`auth.uid() = user_id and private.is_email_verified()`), without `TO authenticated`, without `WITH CHECK` on `UPDATE`, and without category ownership/type enforcement. `deleteRecurringExpense` in `src/app/transactions/actions.ts:683-686` omits `.select("id").maybeSingle()`.
5. **Identified problem:** Unlike `transactions` (which enforces `validate_transaction_integrity()` and RLS category ownership checks), a forged direct PostgREST call can attach another user's private custom `category_id` or an `income` category to a `recurring_expenses` row. Additionally, `deleteRecurringExpense` returns `{ success: true }` when zero rows match.
6. **Evidence supporting the problem:** Direct inspection of `supabase/migrations/20261117000000_recurring_expenses.sql` (lines 58–72) compared against `supabase/migrations/20261111000000_security_and_integrity_hardening.sql` (lines 285–440); inspection of `src/app/transactions/actions.ts` (lines 683–686).
7. **Proposed improvement:** Create a new forward-only, idempotent migration (`supabase/migrations/<timestamp>_harden_recurring_expenses.sql`) that recreates `recurring_expenses` RLS policies scoped `TO authenticated` with explicit `WITH CHECK` on `UPDATE` and category ownership (`user_id = auth.uid()` or global default) + `type = 'expense'` validation, plus a `BEFORE INSERT OR UPDATE OF user_id, category_id` trigger mirroring `validate_transaction_integrity()`. Update `deleteRecurringExpense` to verify `.select("id").maybeSingle()`.
8. **Why this improvement is necessary:** Prevents cross-user category probing/association and invalid income-category recurring templates at the database boundary, bringing `recurring_expenses` to parity with `transactions`.
9. **Alternatives considered:** Server-action-only category validation in `createRecurringExpense` (rejected as sole fix because it does not protect against direct Supabase PostgREST/anon-key client requests).
10. **Why the selected approach is better:** Enforcing ownership and `type = 'expense'` in PostgreSQL RLS + trigger guarantees defense-in-depth regardless of client entry point, while remaining additive for valid data.
11. **Files affected:** New forward-only SQL migration in `supabase/migrations/`, `src/app/transactions/actions.ts`, `tests/categories-and-recurring.test.ts` (optional validation test coverage).
12. **Database impact, if any:** Additive policy/trigger enforcement on `public.recurring_expenses`. Zero columns/tables dropped; no existing rows deleted. Must first run a read-only check on existing `recurring_expenses` rows to verify none violate `type = 'expense'` or ownership before creating the trigger.
13. **Existing-user impact:** None for valid usage (UI only allows selecting the user's expense categories or global expense categories).
14. **Security impact:** Closes a High-severity RLS/integrity gap on `public.recurring_expenses`.
15. **Performance impact:** Negligible (single primary-key/indexed lookup in `categories` on insert/update of recurring templates).
16. **Backward compatibility:** 100% backward compatible with all existing Server Actions and UI components.
17. **Testing required:** Run `npm test`, verify read-only preflight check on staging/prod `recurring_expenses`, test valid and invalid category inserts on staging, test `deleteRecurringExpense` with nonexistent/foreign IDs.
18. **Rollback procedure:** Drop the new `BEFORE INSERT OR UPDATE` trigger on `public.recurring_expenses` and restore the prior 4 policies from `20261117000000_recurring_expenses.sql` in a forward rollback migration; revert `src/app/transactions/actions.ts` via Git.
19. **Approval status:** Pending User Approval
20. **Final implementation status:** Proposed

---

## `DEC-002` — Fix Overspend Clamping Order in `calculateFinancialSummary()`

1. **Decision ID:** `DEC-002`
2. **Date:** 2026-12-14
3. **Area of the application:** Financial Calculation Engine (`src/lib/calculations/finance.ts`)
4. **Existing implementation:** Line 142 clamps `remainingBudgetPaise = Math.max(0, allowancePaise + incomePaise - expensesPaise)` first, and line 144 calculates `budgetAtStartOfTodayPaise = remainingBudgetPaise + todaySpentPaise`.
5. **Identified problem:** When `allowancePaise + incomePaise - expensesPaise < 0`, premature clamping sets `remainingBudgetPaise = 0`, and adding `todaySpentPaise` back creates an artificially inflated `budgetAtStartOfTodayPaise`, inflating `todaySpendingLimit` and understating `overspentAmountToday`.
6. **Evidence supporting the problem:** Direct inspection of `src/lib/calculations/finance.ts:142-150`. Concrete example: `monthlyAllowance = 10`, prior spend `9`, `todaySpent = 50`, `remainingDays = 10` yields `todaySpendingLimit = ₹5.00` instead of `₹0.10`, and `overspentAmountToday = ₹45.00` instead of `₹49.90`.
7. **Proposed improvement:** Compute `budgetAtStartOfTodayPaise = Math.max(0, allowancePaise + incomePaise - expensesPaise + todaySpentPaise)` while keeping `remainingBudgetPaise = Math.max(0, allowancePaise + incomePaise - expensesPaise)` unchanged.
8. **Why this improvement is necessary:** Financial accuracy is mission-critical; overspent students should see an accurate daily limit (`₹0` or exact remaining pre-today allowance divided by remaining days) and accurate `overspentAmountToday`.
9. **Alternatives considered:** Leaving as-is (rejected because it shows misleading positive daily allowance on days where the monthly budget was already exhausted prior to today).
10. **Why the selected approach is better:** Minimal 1-line arithmetic correction preserving integer-paise math, existing public interfaces, and zero change for any non-overspent or mildly overspent case (`expenses <= allowance + income`).
11. **Files affected:** `src/lib/calculations/finance.ts`, `tests/finance.test.ts` (add reproducing regression tests first).
12. **Database impact, if any:** None (pure deterministic calculation).
13. **Existing-user impact:** Only affects users whose total monthly expenses exceed `monthlyAllowance + additionalIncome`; fixes inaccurate daily limit/overspend display for those users while leaving all within-budget users identically unaffected.
14. **Security impact:** None.
15. **Performance impact:** None.
16. **Backward compatibility:** Return object shape `FinancialSummary` and all invariants tested in `tests/finance.test.ts` remain 100% preserved.
17. **Testing required:** Added 14 regression assertions in `tests/finance.test.ts` reproducing KI-01 partial-deficit-today, pre-existing deficit, single-day total-budget exceedance, zero `remainingDays` guard, and additional income + rollover behavior (observed 25/34 pass / 9 failures before fix), then re-ran `tests/finance.test.ts` (34/34 pass), `npm test` (7/7 suites pass), and `npx tsc --noEmit --typeRoots ./node_modules/@types` (exit code 0).
18. **Rollback procedure:** Single-commit `git revert` on `src/lib/calculations/finance.ts` and `tests/finance.test.ts`.
19. **Approval status:** Approved by user (`DEC-002` only) on 2026-12-15
20. **Final implementation status:** Implemented & Verified (awaiting user decision on commit/deploy; not pushed)

---

## `DEC-003` — Harden Proxy IP Extraction & Extend Rate Limiting Across Remaining Mutations

1. **Decision ID:** `DEC-003`
2. **Date:** 2026-12-14
3. **Area of the application:** Abuse Prevention & Server Action Security (`src/lib/security/request-meta.ts`, `src/lib/security/rate-limit.ts`, Server Actions)
4. **Existing implementation:** `getClientIpRateKey()` checks `x-forwarded-for` first (`split(",")[0]`). `rate-limit.ts` uses an in-memory `Map` per Serverless instance. Auth/contact/transaction mutations use limiters, whereas `createCustomCategory`, `deleteCustomCategory`, `createRecurringExpense`, `deleteRecurringExpense`, `logRecurringExpenseAsTransaction`, `saveOnboardingBudget`, and `startNewMonthFromPrevious` do not.
5. **Identified problem:** Client-supplied `X-Forwarded-For` headers can spoof rate-limit buckets if prioritized over Vercel's trusted edge header (`x-vercel-forwarded-for` / `x-real-ip`); unthrottled Server Actions can be scripted to flood database inserts; in-memory `Map` state is not shared across Serverless cold starts/instances.
6. **Evidence supporting the problem:** Direct inspection of `src/lib/security/request-meta.ts:11-13`, `src/lib/security/rate-limit.ts:34`, `src/app/transactions/actions.ts`, `src/app/(auth)/actions.ts:827`, `src/app/dashboard/actions.ts:61`.
7. **Proposed improvement:**
   - **Step A (Zero-cost, Immediate upon approval):** Update `getClientIpRateKey()` to prefer `x-vercel-forwarded-for` / `x-real-ip` before `x-forwarded-for`, and attach `txMutationLimiter` (or equivalent user-scoped sliding-window limiter) to the 7 unguarded mutation Server Actions.
   - **Step B (Architecture Evaluation with User):** Present options for shared cross-instance rate limiting—e.g. a lightweight Supabase PostgreSQL RPC rate-limit check (zero external cost, uses existing Supabase) vs. Upstash Redis (free tier / paid at scale)—and implement only whichever option you approve.
8. **Why this improvement is necessary:** Prevents trivial `X-Forwarded-For` header spoofing and excessive write flooding on category, recurring, and budget mutations.
9. **Alternatives considered:** Immediately adding Upstash Redis without asking (rejected per Master Plan Section 4.E: never add external/paid services without discussing cost, benefits, alternatives, and getting approval).
10. **Why the selected approach is better:** Step A immediately hardens header trust and covers all mutation routes at zero cost with no new infrastructure, while letting the user decide deliberately on cross-instance storage in Step B.
11. **Files affected:** `src/lib/security/request-meta.ts`, `src/app/transactions/actions.ts`, `src/app/(auth)/actions.ts`, `src/app/dashboard/actions.ts`, `tests/auth.test.ts`.
12. **Database impact, if any:** None for Step A. (Step B would only touch the DB if a Supabase RPC rate-limit table is explicitly chosen and approved.)
13. **Existing-user impact:** Transparent under normal human usage; high-frequency automated bursts receive friendly `"Too many requests"` errors.
14. **Security impact:** Improves abuse/brute-force/flooding resistance (`Medium` severity).
15. **Performance impact:** Negligible O(k) in-memory check for Step A.
16. **Backward compatibility:** Preserves all Server Action signatures and UI flows.
17. **Testing required:** Extend `tests/auth.test.ts` for header precedence (`x-vercel-forwarded-for` / `x-real-ip` vs spoofed `x-forwarded-for`), run `npm test`, typecheck, and `npm run build`.
18. **Rollback procedure:** `git revert` on modified security helper and Server Action files.
19. **Approval status:** Pending User Approval
20. **Final implementation status:** Proposed

---

## `DEC-004` — Pin `typeRoots` in `tsconfig.json` & Verify Clean Lint / Production Build

1. **Decision ID:** `DEC-004`
2. **Date:** 2026-12-14
3. **Area of the application:** TypeScript & Build Tooling (`tsconfig.json`, ESLint configuration)
4. **Existing implementation:** `tsconfig.json` omits `typeRoots`, and no ESLint config file is committed (causing `npm run lint` to prompt interactively).
5. **Identified problem:** Running standard `npx tsc --noEmit` fails with exit code 1 (`TS6053`) because TypeScript scans stray `@types/*` directories (`draco3d`, `three`, `webxr`, etc.) in parent folder `C:/Users/ippvl/node_modules/@types`.
6. **Evidence supporting the problem:** Verified directly in this session: `npx tsc --noEmit` exited `1` with 6 `TS6053` errors, whereas `npx tsc --noEmit --typeRoots ./node_modules/@types` exited `0` with zero errors.
7. **Proposed improvement:** Add `"typeRoots": ["./node_modules/@types"]` to `compilerOptions` in `tsconfig.json` (and optionally add a standard Next.js ESLint config if approved so `npm run lint` runs non-interactively).
8. **Why this improvement is necessary:** Ensures standard `npx tsc --noEmit` and CI checks pass reliably regardless of sibling/parent directories on developer machines.
9. **Alternatives considered:** Leaving `tsconfig.json` untouched and remembering `--typeRoots` manually (rejected as error-prone for automated verification).
10. **Why the selected approach is better:** Clean 1-line config pin with zero runtime impact and deterministic TypeScript resolution.
11. **Files affected:** `tsconfig.json` (and `.eslintrc.json` / `eslint.config.*` only if lint setup is separately approved).
12. **Database impact, if any:** None.
13. **Existing-user impact:** Zero impact on production behavior or users.
14. **Security impact:** Enables reliable automated static checks cleanly.
15. **Performance impact:** Slightly faster TypeScript type resolution (skips scanning parent `node_modules`).
16. **Backward compatibility:** 100% compatible with Next.js 15 / Vercel builds.
17. **Testing required:** Run `npx tsc --noEmit`, `npm test`, and `npm run build` after change.
18. **Rollback procedure:** Remove `"typeRoots"` line from `tsconfig.json`.
19. **Approval status:** Pending User Approval
20. **Final implementation status:** Proposed

---

## `DEC-005` — Staging Verification of Live Supabase Policies, Auth Anti-Enumeration & Query Scalability

1. **Decision ID:** `DEC-005`
2. **Date:** 2026-12-14
3. **Area of the application:** Database Verification, Authentication Edge Cases & Query Scalability
4. **Existing implementation:** `signup` (`src/app/(auth)/actions.ts:292-300`) triggers `dispatchSignupResend` when `identities.length === 0`; `getTransactions()` (`src/app/transactions/actions.ts:357-362`) and `loadVerifiedBudgetContext()` (`src/lib/budget-context.ts:110-117`) fetch unbounded rows. Live Supabase `pg_policies` state has not been verified via SQL Inspector in this audit yet.
5. **Identified problem:** Static inspection alone cannot confirm live production/staging RLS policies match migration files, cannot confirm Supabase's runtime response for `resend` on already-confirmed emails (`SEC-04`), and unbounded queries will eventually slow down as active users accumulate thousands of transactions.
6. **Evidence supporting the problem:** Inspection of `src/app/(auth)/actions.ts:292-300`, `src/app/transactions/actions.ts:357-362`, and `src/lib/budget-context.ts:110-117`.
7. **Proposed improvement:**
   1. Guide user step-by-step through a single read-only SQL query in Supabase SQL Editor to verify live RLS policies, triggers, and grants across `profiles`, `budgets`, `categories`, `transactions`, `recurring_expenses`, and `private.is_email_verified()`.
   2. Test cross-user authorization (Account A vs Account B) and already-confirmed signup anti-enumeration on a staging environment or safe test accounts.
   3. Inspect and confirm safe query bounds / pagination plans for `getTransactions()` once user history grows.
8. **Why this improvement is necessary:** Master Plan Section 4 forbids assuming security controls work merely from code—live DB policies and multi-account isolation must be empirically verified.
9. **Alternatives considered:** Skipping live verification (rejected as incomplete security audit).
10. **Why the selected approach is better:** Read-only verification carries zero risk to the 7 production users while eliminating blind spots.
11. **Files affected:** Documentation updates in `docs/SECURITY_AUDIT.md`, `docs/TESTING_REPORT.md` initially; code changes only if verification uncovers an actual defect (`actions.ts` / pagination).
12. **Database impact, if any:** Zero modifications during verification (read-only `SELECT` inspection queries only).
13. **Existing-user impact:** None.
14. **Security impact:** Confirms live database isolation and authentication anti-enumeration guarantees.
15. **Performance impact:** Identifies future scaling threshold before latency appears.
16. **Backward compatibility:** 100% preserved.
17. **Testing required:** Read-only Supabase `pg_policies` / `pg_trigger` output review + two-test-account cross-user access test + staging signup resend test.
18. **Rollback procedure:** N/A for read-only verification; Git revert for any subsequent code adjustment.
19. **Approval status:** Pending User Approval
20. **Final implementation status:** Proposed
