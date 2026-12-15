# MoneyControlr — Known Issues & Gaps

**Last Updated:** 2026-12-15  
**Phase:** `DEC-002` Applied Locally (awaiting next approval)

---

## Resolved Issues

### `KI-01` [RESOLVED Locally — `DEC-002`] Overspend Clamping Inflated `todaySpendingLimit` in `calculateFinancialSummary`
- **Location:** `src/lib/calculations/finance.ts` (lines 142–146)
- **Fix Applied:** Retained `unclampedRemainingBudgetPaise = allowancePaise + incomePaise - expensesPaise` and computed `budgetAtStartOfTodayPaise = Math.max(0, unclampedRemainingBudgetPaise + todaySpentPaise)` while preserving `remainingBudgetPaise = Math.max(0, unclampedRemainingBudgetPaise)`.
- **Verification:** Reproduced 9/34 assertions failing before fix (`25/34`), then verified **34/34 passing** in `tests/finance.test.ts` and all 7 suites in `npm test` after fix.

---

## Remaining Confirmed Defects & Risks

### `KI-02` [HIGH — Database / RLS Security] `public.recurring_expenses` Lacks Category Ownership/Type Integrity & Strict Update `WITH CHECK`
- **Location:** `supabase/migrations/20261117000000_recurring_expenses.sql` (lines 58–72)
- **Root Cause:** Unlike `transactions` (hardened in `20261111000000_security_and_integrity_hardening.sql`), `recurring_expenses` RLS policies omit `TO authenticated`, the `UPDATE` policy omits an explicit `WITH CHECK`, and there is no RLS check or `BEFORE INSERT OR UPDATE` trigger ensuring `category_id` belongs to `user_id` (or is a global default) and has `type = 'expense'`.
- **Impact:** Direct Supabase client/PostgREST calls could insert or update a recurring expense referencing an `income` category or another user's private custom `category_id`.

### `KI-03` [MEDIUM — Rate Limiting & Proxy Trust] Per-Instance Memory Limiter, `X-Forwarded-For` Precedence, and Missing Action Limiters
- **Location:** `src/lib/security/rate-limit.ts` (line 34), `src/lib/security/request-meta.ts` (lines 11–13), `src/app/transactions/actions.ts` (`createCustomCategory`, `deleteCustomCategory`, `createRecurringExpense`, `deleteRecurringExpense`, `logRecurringExpenseAsTransaction`), `src/app/(auth)/actions.ts` (`saveOnboardingBudget`), `src/app/dashboard/actions.ts` (`startNewMonthFromPrevious`).
- **Root Cause:**
  1. `rate-limit.ts` uses an in-memory `Map`, which does not share state across Vercel Serverless instances and resets on cold starts.
  2. `getClientIpRateKey()` prioritizes `x-forwarded-for` before checking Vercel-set headers such as `x-vercel-forwarded-for` / `x-real-ip`.
  3. Several state-mutating Server Actions (`createCustomCategory`, `deleteCustomCategory`, `createRecurringExpense`, `deleteRecurringExpense`, `logRecurringExpenseAsTransaction`, `saveOnboardingBudget`, `startNewMonthFromPrevious`) do not enforce a rate limiter.

### `KI-04` [MEDIUM — TypeScript Build / Tooling Hygiene] Parent-Directory `C:\Users\ippvl\node_modules` Causes `tsc` (`TS6053`) & Local Sandbox `npm run build` (`EPERM` on `buffer`) Failures
- **Location:** `tsconfig.json` & local dependency resolution (`./node_modules/buffer` is absent, while stray `C:\Users\ippvl\node_modules` exists 4 levels above the workspace)
- **Root Cause:**
  1. Without `typeRoots` pinned to `./node_modules/@types`, `tsc` walks up parent directories and attempts to resolve `C:/Users/ippvl/node_modules/@types/{draco3d,offscreencanvas,react-reconciler,stats.js,three,webxr}/index.d.ts`, producing `TS6053` errors (exit code 1). Running with `--typeRoots ./node_modules/@types` exits cleanly with code 0.
  2. During `npm run build`, `@supabase/storage-js/dist/index.mjs` (imported via `@supabase/supabase-js` -> `src/lib/supabase/client.ts`) resolves `buffer`, which is not in `./node_modules` (`Test-Path node_modules/buffer` is `False`). Webpack walks up to `../../../../node_modules/buffer/index.js` (`C:\Users\ippvl\node_modules\buffer\index.js`) outside the workspace and hits `EPERM: operation not permitted` in the sandbox.
- **Related Tooling Note:** `npm run lint` (`next lint`) previously prompted interactively for ESLint configuration because no ESLint config file exists in the repository.

### `KI-05` [LOW — Server Action Ownership Feedback] `deleteRecurringExpense` Lacks Row-Count Verification
- **Location:** `src/app/transactions/actions.ts` (lines 683–686)
- **Root Cause:** `deleteRecurringExpense` omits `.select("id").maybeSingle()`, returning `{ success: true }` even when no row matches `id` + `user_id` (unlike `deleteTransaction`).

---

## Potential Weaknesses Requiring Verification

1. **`signup` Anti-Enumeration on Already-Confirmed Emails (`src/app/(auth)/actions.ts:292-300`):** Verify against a staging Supabase instance what `dispatchSignupResend` returns when called for an email whose account is already verified (`identities: []`), confirming no error leak occurs.
2. **Database Live Grants & Policies Inspection:** Read-only `pg_policies` / `pg_proc` audit on Supabase PostgreSQL has not yet been executed to confirm live schema matches `supabase/migrations/` cleanly (especially in case production dashboard tweaks occurred).
3. **Unbounded Dataset Fetches (`src/lib/budget-context.ts`, `src/app/transactions/actions.ts`):** `getTransactions()` and `loadVerifiedBudgetContext()` do not paginate; acceptable for 7 users today, monitor as transaction volume grows.
4. **CSP Inline Script/Style Policy (`next.config.ts`):** Uses `'unsafe-inline'` for Next.js compatibility; nonces could be evaluated in a future hardening pass.
