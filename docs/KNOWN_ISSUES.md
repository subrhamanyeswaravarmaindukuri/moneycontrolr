# MoneyControlr — Known Issues & Gaps

**Last Updated:** 2026-12-15  
**Phase:** `DEC-001` Implemented Locally (Migration Not Yet Applied to Production)

---

## Resolved Issues

### `KI-01` [RESOLVED & Committed Locally (`dd61666`) — `DEC-002`] Overspend Clamping Inflated `todaySpendingLimit` in `calculateFinancialSummary`
- **Location:** `src/lib/calculations/finance.ts` (lines 142–146)
- **Fix Applied:** Retained `unclampedRemainingBudgetPaise = allowancePaise + incomePaise - expensesPaise` and computed `budgetAtStartOfTodayPaise = Math.max(0, unclampedRemainingBudgetPaise + todaySpentPaise)` while preserving `remainingBudgetPaise = Math.max(0, unclampedRemainingBudgetPaise)`.
- **Verification:** Reproduced 9/34 assertions failing before fix (`25/34`), then verified **34/34 passing** in `tests/finance.test.ts` and all 7 suites in `npm test` after fix.

---

## Remaining Confirmed Defects & Risks

### `KI-02` [HIGH — Pending Production SQL Apply (`DEC-001`)] `public.recurring_expenses` Lacks Category Ownership/Type Integrity & Strict Update `WITH CHECK`
- **Location:** `supabase/migrations/20261117000000_recurring_expenses.sql` (lines 58–72) -> **Addressed locally in `supabase/migrations/20261215000000_harden_recurring_expenses.sql`**
- **Status:** Forward-only migration created locally (`PUBLIC`/`anon` privileges revoked, `authenticated` CRUD-only, `TO authenticated` RLS with `UPDATE WITH CHECK`, `VOLATILE SECURITY DEFINER` integrity triggers on `recurring_expenses` and `categories`). Remains **Pending Manual Execution in Supabase** (`Not Applied to Production`).
- **Related Follow-up (`DEC-006`, Unapproved):** Same temporal `UPDATE OF type, user_id` guard on `public.categories` for `public.transactions` remains out of `DEC-001` scope until `public.transactions` is audited via read-only SQL.

### `KI-03` [PARTIALLY RESOLVED Locally — `DEC-003` Step A; Step B Deferred] In-Memory Limiter Remains Per-Instance
- **Location:** `src/lib/security/rate-limit.ts`, `src/lib/security/request-meta.ts`, `src/app/transactions/actions.ts`, `src/app/(auth)/actions.ts`, `src/app/dashboard/actions.ts`
- **Status Update (`DEC-003` Step A — Local):**
  1. **Resolved locally:** Proxy IP extraction (`resolveClientIpFromHeaders`) now prefers `x-vercel-forwarded-for` -> `x-real-ip` -> `x-forwarded-for`; `tx-write` uses user-ID-only keys (`30/60s`) shared with `logRecurringExpenseAsTransaction`; dedicated user-ID-only limiters now guard category (`20/5m`), recurring (`20/5m`), and budget (`10/5m`) actions.
  2. **Remaining limitation (Step B Deferred):** `rate-limit.ts` remains an in-memory `Map` (not shared across Vercel Serverless instances / resets on cold starts); live Vercel edge header forwarding also requires post-deploy verification. Not yet committed, pushed, or deployed.

### `KI-04` [PARTIALLY RESOLVED Locally — `DEC-004`] TypeScript `TS6053` Fixed; External `buffer` Sandbox `EPERM` & ESLint Prompt Remain
- **Location:** `tsconfig.json` & local dependency resolution (`./node_modules/buffer` is absent, while stray `C:\Users\ippvl\node_modules` exists 4 levels above the workspace)
- **Status Update (`DEC-004`):**
  1. **Resolved locally (`tsconfig.json`):** Added `"typeRoots": ["./node_modules/@types"]` to `compilerOptions` (no ESLint configuration added). Plain `npx tsc --noEmit` now passes cleanly (`exit code 0`). Not yet committed, pushed, or deployed.
  2. **Remaining sandbox build issue:** Because `./node_modules/buffer` is absent (`Test-Path node_modules/buffer` is `False`), `@supabase/storage-js/dist/index.mjs` resolves `buffer` up to external parent `C:\Users\ippvl\node_modules\buffer\index.js`, so **sandboxed** `npm run build` still fails with `EPERM: operation not permitted` (full-filesystem `npm run build` passes cleanly with `19/19` static pages).
  3. **Related Tooling Note:** No ESLint configuration was added in `DEC-004`; `npm run lint` (`next lint`) still prompts interactively without an ESLint config file.

### `KI-05` [RESOLVED Locally — `DEC-001`] `deleteRecurringExpense` Lacks Row-Count Verification
- **Location:** `src/app/transactions/actions.ts` (`deleteRecurringExpense`, lines 707–718)
- **Fix Applied:** Chained `.select("id").maybeSingle()` onto the `delete()` query (trimming `recurringId`) and returned `{ error: deleteError?.message || "Recurring expense not found or could not be deleted." }` when `!deletedRec`.

---

## Potential Weaknesses Requiring Verification

1. **`signup` Anti-Enumeration on Already-Confirmed Emails (`src/app/(auth)/actions.ts:292-300`):** Verify against a staging Supabase instance what `dispatchSignupResend` returns when called for an email whose account is already verified (`identities: []`), confirming no error leak occurs.
2. **Database Live Grants & Policies Inspection:** Read-only `pg_policies` / `pg_proc` audit on Supabase PostgreSQL has not yet been executed to confirm live schema matches `supabase/migrations/` cleanly (especially in case production dashboard tweaks occurred).
3. **Unbounded Dataset Fetches (`src/lib/budget-context.ts`, `src/app/transactions/actions.ts`):** `getTransactions()` and `loadVerifiedBudgetContext()` do not paginate; acceptable for 7 users today, monitor as transaction volume grows.
4. **CSP Inline Script/Style Policy (`next.config.ts`):** Uses `'unsafe-inline'` for Next.js compatibility; nonces could be evaluated in a future hardening pass.
