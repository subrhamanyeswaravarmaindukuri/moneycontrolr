# MoneyControlr — Decision Register

This register records every significant architectural, database, security, financial, and tooling decision under the Production-Safe Code Improvement Master Plan.  
Historical ADRs (`ADR 0001` through `ADR 0017`) remain preserved untouched in `decisions.md` at the repository root.

---

## `DEC-001` — Harden `public.recurring_expenses` Database Integrity, RLS Policies & Delete Ownership Check

1. **Decision ID:** `DEC-001`
2. **Date:** 2026-12-14
3. **Area of the application:** Database Security & RLS (`public.recurring_expenses`), Recurring Expenses Server Actions
4. **Existing implementation:** `supabase/migrations/20261117000000_recurring_expenses.sql` creates `public.recurring_expenses` and 4 RLS policies (`auth.uid() = user_id and private.is_email_verified()`), without `TO authenticated`, without `WITH CHECK` on `UPDATE`, and without category ownership/type enforcement. `deleteRecurringExpense` in `src/app/transactions/actions.ts:707-719` omits `.select("id").maybeSingle()`.
5. **Identified problem:** Unlike `transactions` (which enforces `validate_transaction_integrity()` and RLS category ownership checks), a forged direct PostgREST call can attach another user's private custom `category_id` or an `income` category to a `recurring_expenses` row. Additionally, `"Verified users can update own categories"` (`20261111000000:389-400`) allows an authenticated user via direct PostgREST `UPDATE` to change `categories.type` from `'expense'` to `'income'` even while referenced by `recurring_expenses`, and `deleteRecurringExpense` returns `{ success: true }` when zero rows match.
6. **Evidence supporting the problem:** Direct inspection of `supabase/migrations/20261117000000_recurring_expenses.sql` (lines 47–80), `supabase/migrations/20261111000000_security_and_integrity_hardening.sql` (lines 130–267, 362–469), `supabase/migrations/20261109000000_init_schema.sql`, `src/app/transactions/actions.ts` (lines 383–792), `src/lib/budget-context.ts` (lines 124–136), and `src/types/database.types.ts` (lines 73–86, 199–228), **confirmed by live Supabase inspection**: 1 existing record (0 non-compliant), RLS enabled, all 4 policies scoped to `{public}`, no `UPDATE WITH CHECK`, only `trg_recurring_updated_at` exists, and pre-migration `relacl` captured on `public.recurring_expenses` is `{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` (confirming `anon` and `authenticated` held full `arwdDxtm` grants while `PUBLIC` had no explicit grant entry).
7. **Proposed improvement:** Create a new forward-only, idempotent migration (`supabase/migrations/20261215000000_harden_recurring_expenses.sql`) that: (a) revokes ALL privileges on `public.recurring_expenses` from `PUBLIC` and `anon`, revokes `TRUNCATE`, `TRIGGER`, and `REFERENCES` from `authenticated`, and grants `SELECT, INSERT, UPDATE, DELETE` to `authenticated` (`postgres` and `service_role` untouched); (b) preserves `trg_recurring_updated_at`; (c) creates `public.validate_recurring_expense_integrity()` (`VOLATILE`, `SECURITY DEFINER`, `set search_path = ''`, acquiring `FOR SHARE` on `public.categories`) attached `BEFORE INSERT OR UPDATE OF user_id, category_id` on `public.recurring_expenses`; (d) creates `public.validate_category_reference_integrity()` (`VOLATILE`, `SECURITY DEFINER`, `set search_path = ''`) attached `AFTER UPDATE OF type, user_id` on `public.categories` so concurrent `FOR SHARE` + `AFTER UPDATE` serializes under PostgreSQL `READ COMMITTED` and blocks changing `type` away from `'expense'` or reassigning owner while referenced by `public.recurring_expenses` (leaving `public.transactions` separate as `DEC-006`); (e) revokes direct `EXECUTE` on both trigger functions from `PUBLIC`, `anon`, and `authenticated` after trigger creation; and (f) replaces the 4 `recurring_expenses` RLS policies with policies scoped `TO authenticated` enforcing `(select auth.uid()) = user_id`, `(select private.is_email_verified())`, and category ownership + `c.type = 'expense'` in `INSERT` and `UPDATE` (`WITH CHECK`). Update `deleteRecurringExpense` in `src/app/transactions/actions.ts` to verify `.select("id").maybeSingle()`.
8. **Why this improvement is necessary:** Prevents table truncation (`TRUNCATE` bypasses RLS), unnecessary DDL privileges, cross-user category probing/association, invalid non-expense recurring templates at the database boundary, and silent false-positive deletes in `deleteRecurringExpense`.
9. **Alternatives considered:** Server-action-only category validation in `createRecurringExpense` (rejected as sole fix because it does not protect against direct Supabase PostgREST/anon-key client requests or missing `TRUNCATE` restrictions).
10. **Why the selected approach is better:** Enforcing ownership, `type = 'expense'`, role-scoped RLS (`TO authenticated`), least-privilege grants, and `SECURITY DEFINER` trigger validation brings `recurring_expenses` to parity with `transactions` while preserving 100% of existing valid records and UI behavior.
11. **Files affected:** `supabase/migrations/20261215000000_harden_recurring_expenses.sql` and `src/app/transactions/actions.ts` (`deleteRecurringExpense` only). (`src/types/database.types.ts` and UI components require no edits.)
12. **Database impact, if any:** Additive policy/trigger/privilege hardening on `public.recurring_expenses`. Zero columns/tables dropped, zero existing rows modified, `trg_recurring_updated_at` preserved untouched. Live preflight already confirmed 1 recurring record exists and 0 rows are non-compliant.
13. **Existing-user impact:** None for valid usage (`createRecurringExpense`, `getRecurringExpenses`, `logRecurringExpenseAsTransaction`, and `loadVerifiedBudgetContext` all operate identically for the 7 existing users).
14. **Security impact:** Closes a High-severity RLS/integrity & `TRUNCATE` privilege gap on `public.recurring_expenses`.
15. **Performance impact:** Negligible (uses `(select auth.uid())` and `(select private.is_email_verified())` initplan pattern plus single PK lookup in `categories` on insert/update of `user_id`/`category_id`).
16. **Backward compatibility:** 100% backward compatible with all existing Server Actions, `database.types.ts`, and UI components.
17. **Testing required:** Run `npm test`, `npx tsc --noEmit --typeRoots ./node_modules/@types`, and `npm run build` locally; after user executes approved migration on Supabase, run verification SQL on `pg_policies`, `role_table_grants`, `routine_privileges`, and `triggers`, plus verify UI create/log/delete flows (two-session concurrency test recommended on staging if `REPEATABLE READ` clients are ever introduced).
18. **Rollback procedure:** Execute the verified forward rollback SQL below (drops `trg_recurring_expenses_validate_integrity`, `public.validate_recurring_expense_integrity()`, `trg_categories_protect_recurring_integrity`, and `public.validate_category_reference_integrity()`; restores the 4 prior policies from `20261117000000_recurring_expenses.sql`; restores `SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN` for `anon`; restores `TRUNCATE, REFERENCES, TRIGGER` for `authenticated` while its CRUD and `MAINTAIN` grants remain intact; leaves `postgres` and `service_role` untouched; adds **no** `PUBLIC` grant because verified pre-migration `relacl` `{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` had no explicit `PUBLIC` entry; preserves `trg_recurring_updated_at`), and revert `src/app/transactions/actions.ts` via Git.
    ```sql
    begin;

    drop trigger if exists trg_recurring_expenses_validate_integrity on public.recurring_expenses;
    drop function if exists public.validate_recurring_expense_integrity();

    drop trigger if exists trg_categories_protect_recurring_integrity on public.categories;
    drop function if exists public.validate_category_reference_integrity();

    drop policy if exists "Verified users can view own recurring expenses" on public.recurring_expenses;
    drop policy if exists "Verified users can insert own recurring expenses" on public.recurring_expenses;
    drop policy if exists "Verified users can update own recurring expenses" on public.recurring_expenses;
    drop policy if exists "Verified users can delete own recurring expenses" on public.recurring_expenses;

    create policy "Users can view their own recurring expenses"
      on public.recurring_expenses for select
      using (auth.uid() = user_id and private.is_email_verified());

    create policy "Users can insert their own recurring expenses"
      on public.recurring_expenses for insert
      with check (auth.uid() = user_id and private.is_email_verified());

    create policy "Users can update their own recurring expenses"
      on public.recurring_expenses for update
      using (auth.uid() = user_id and private.is_email_verified());

    create policy "Users can delete their own recurring expenses"
      on public.recurring_expenses for delete
      using (auth.uid() = user_id and private.is_email_verified());

    grant select, insert, update, delete, truncate, references, trigger, maintain on table public.recurring_expenses to anon;
    grant truncate, references, trigger on table public.recurring_expenses to authenticated;

    commit;
    ```
19. **Approval status:** Approved for Local Implementation by user on 2026-12-15 (Production DB execution, commit, push & deploy remain unapproved/pending)
20. **Final implementation status:** Implemented Locally — Not Applied to Production (migration file created, `deleteRecurringExpense` updated; SQL not yet executed in Supabase)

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
   - **Step A (Implemented Locally):**
     1. Extract pure `resolveClientIpFromHeaders()` in `src/lib/security/rate-limit.ts` (re-exported from `src/lib/security/request-meta.ts`) preferring `x-vercel-forwarded-for` > `x-real-ip` > `x-forwarded-for` > `"unknown"`, safely skipping empty/whitespace values while preserving `getClientIpRateKey(scope, extra?)`.
     2. Add `getUserRateKey(scope, userId)` for **user-ID-only** buckets on authenticated mutations (applied strictly after `getUser()` + `email_confirmed_at` checks):
        - `txMutationLimiter` (`30` / `60s`, no cooldown): unified `"tx-write"` across `createTransaction`, `updateTransaction`, `deleteTransaction` (migrated from `${ip}:${user.id}` to `user.id`-only so IP hops/spoofing cannot split buckets), and `logRecurringExpenseAsTransaction`.
        - `categoryMutationLimiter` (`20` / `5 min`, `"category-write"`): `createCustomCategory`, `deleteCustomCategory`.
        - `recurringMutationLimiter` (`20` / `5 min`, `"recurring-write"`): `createRecurringExpense`, `deleteRecurringExpense`.
        - `budgetMutationLimiter` (`10` / `5 min`, `"budget-write"`, exported from `rate-limit.ts`): `saveOnboardingBudget`, `startNewMonthFromPrevious`.
   - **Step B (Deferred — Separate Future Decision):** Evaluate cross-instance shared rate limiting (Supabase Postgres RPC vs. Upstash Redis) separately before modifying DB or adding external services.
8. **Why this improvement is necessary:** Prevents trivial `X-Forwarded-For` header spoofing, closes `logRecurringExpenseAsTransaction` transaction-insert bypass, prevents mobile/IP-hop bypass of authenticated mutation buckets, and throttles category, recurring, and budget mutation flooding without blocking normal student use.
9. **Alternatives considered:** Immediately adding Upstash Redis without asking (rejected per Master Plan Section 4.E) or keeping combined `${ip}:${user.id}` keys on transaction/budget mutations (rejected because rotating client IPs splits user buckets).
10. **Why the selected approach is better:** Step A hardens edge-header trust, unifies all transaction writes under one user-ID-only `30/min` bucket with zero cooldown friction for sequential bill logging, keeps unrelated buckets separate, adds zero dependencies/DB changes, and leaves cross-instance storage deliberately deferred to Step B.
11. **Files affected:** `src/lib/security/rate-limit.ts`, `src/lib/security/request-meta.ts`, `src/app/transactions/actions.ts`, `src/app/(auth)/actions.ts`, `src/app/dashboard/actions.ts`, `tests/auth.test.ts` (`Step B` deferred; zero SQL/DB changes).
12. **Database impact, if any:** None for Step A. (Step B would only touch the DB if a Supabase RPC rate-limit table is explicitly chosen and approved in a future decision.)
13. **Existing-user impact:** Transparent under normal human usage; campus Wi-Fi users remain isolated by `user.id`; bursts receive friendly `"Too many ... requests"` errors. *(Remaining limitation: limits remain per-Lambda-instance in-memory until Step B; manual verification needed on live Vercel edge headers after deploy.)*
14. **Security impact:** Improves abuse/spoofing/flooding resistance across all mutation actions (`Medium` severity).
15. **Performance impact:** Negligible O(k) in-memory check for Step A.
16. **Backward compatibility:** Preserves all Server Action signatures, UI contracts, and auth/email-verification/RLS checks.
17. **Testing required:** Added proxy-header precedence, whitespace/multi-IP fallback, user-ID isolation, sequential recurring-bill logging, burst threshold, and `budgetMutationLimiter` recovery tests in `tests/auth.test.ts`; ran `npm test` (`7/7` suites pass), plain `npx tsc --noEmit` (`exit code 0`), and full-filesystem `npm run build` (`exit code 0`, `19/19` static pages).
18. **Rollback procedure:** `git revert` on modified security helper, Server Action, and test files.
19. **Approval status:** Step A Approved by user on 2026-12-16 (Step B remains deferred / separate decision; no DB/commit/push/deploy)
20. **Final implementation status:** Step A Implemented & Verified Locally (uncommitted; Step B deferred)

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
11. **Files affected:** `tsconfig.json` only (no ESLint configuration file was added under this decision).
12. **Database impact, if any:** None.
13. **Existing-user impact:** Zero impact on production behavior or users.
14. **Security impact:** Enables reliable automated static checks cleanly.
15. **Performance impact:** Slightly faster TypeScript type resolution (skips scanning parent `node_modules`).
16. **Backward compatibility:** 100% compatible with Next.js 15 / Vercel builds.
17. **Testing required:** Ran plain `npx tsc --noEmit` (`exit code 0`), `npm test` (all 7 suites passed), sandboxed `npm run build` (`exit code 1` on external parent `C:\Users\ippvl\node_modules\buffer\index.js` `EPERM`), and full-filesystem `npm run build` (`exit code 0`, `19/19` static pages, Next.js type & lint checks passed).
18. **Rollback procedure:** Remove `"typeRoots": ["./node_modules/@types"],` line from `tsconfig.json`.
19. **Approval status:** Approved by user (`tsconfig.json` `typeRoots` fix only) on 2026-12-15
20. **Final implementation status:** Implemented & Verified Locally (not committed, pushed, or deployed; no ESLint config added)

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
