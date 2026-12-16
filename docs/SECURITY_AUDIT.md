# MoneyControlr — Security Audit Report

**Audit Date:** 2026-12-14  
**Scope:** Static source inspection across `src/`, `supabase/migrations/`, `next.config.ts`, `tsconfig.json`, `.env.example`, and automated unit tests (`tests/*.test.ts`).  
**Limitations of This Review:** Live multi-account runtime testing against a staging Supabase project and live production HTTP header inspection were **not** executed during Phase 1 (read-only baseline). Accordingly, database behavior inferred solely from migration SQL without live `pg_catalog` introspection is clearly marked as *potential / requires staging verification*, and this report does **not** claim the application is 100% secure.

---

## Executive Summary of Findings

| ID | Area | Severity | Classification | Summary |
| :--- | :--- | :--- | :--- | :--- |
| `SEC-01` | Supabase / RLS (`recurring_expenses`) | **High** | Implemented Locally (`DEC-001`, Pending Prod Migration) | Hardening migration `20261215000000_harden_recurring_expenses.sql` created locally (`PUBLIC`/`anon` revoked, `authenticated` CRUD-only, `TO authenticated` RLS + `WITH CHECK`, `VOLATILE SECURITY DEFINER` triggers on `recurring_expenses` & `categories`). **Not yet applied to Supabase.** |
| `SEC-02` | Rate Limiting & Proxy Trust | **Medium** | Step A Fixed Locally (`DEC-003`); Step B Deferred | Step A fixed proxy header precedence (`x-vercel-forwarded-for` > `x-real-ip` > `x-forwarded-for`), switched `tx-write` to user-ID-only, and added `user.id` limiters to all 7 previously unguarded mutation actions. **Remaining:** in-memory `Map` is per-instance until **Step B** (shared store), plus post-deploy Vercel header check. |
| `SEC-03` | Authorization / Mutation Feedback (`deleteRecurringExpense`) | **Low** | Fixed Locally (`DEC-001`) | `deleteRecurringExpense` updated in `src/app/transactions/actions.ts` to use `.select("id").maybeSingle()` and return an error when no matching row is deleted. |
| `SEC-04` | Auth Anti-Enumeration Edge Case (`signup`) | **Low** | Potential Issue (Verify on Staging) | `signup` calls `dispatchSignupResend` when `identities.length === 0`; if Supabase returns a non-uniform error for already-confirmed emails, behavior should be verified against staging Supabase. |
| `SEC-05` | Content Security Policy (`next.config.ts`) | **Informational** | Improvement Recommendation | `script-src` and `style-src` currently allow `'unsafe-inline'`; can be hardened later with nonces/strict-dynamic after verifying Next.js 15 hydration compatibility. |
| `SEC-06` | Unbounded Cycle / Transaction Queries | **Low** | Improvement Recommendation | `getTransactions()` and `loadVerifiedBudgetContext()` fetch unbounded rows (`transactions`, `categories`, `recurring_expenses`). Manageable for 7 users; will need limits/pagination as history grows. |

---

## Detailed Domain Assessment (Sections A–G)

### A. Authentication (`src/middleware.ts`, `src/app/(auth)/actions.ts`, `src/app/auth/callback/route.ts`, `src/lib/security/auth-validation.ts`)
- **Verified Protections:**
  - **Middleware Enforcement (`src/middleware.ts`)**: Protects `/dashboard`, `/transactions`, `/budgets`, `/onboarding`, `/settings`. Fails closed to `/login?error=auth_unavailable` if Supabase env vars are missing/placeholder (`hasConfiguredSupabaseEnv()`). Unverified users (`!user.email_confirmed_at`) are redirected to `/verify-email`. Verified users visiting `/login`, `/signup`, or `/verify-email` are redirected to `/dashboard`.
  - **Server-Side Verification**: Every protected Server Action (`requireVerifiedUser()` in `src/lib/security/server-auth.ts`, `loadVerifiedBudgetContext()` in `src/lib/budget-context.ts`, `saveOnboardingBudget`, `startNewMonthFromPrevious`, `changePassword`, `changeEmail`) independently calls `supabase.auth.getUser()` and checks `user.email_confirmed_at` on the server.
  - **Session Revocation**: `resetPassword` invokes `supabase.auth.signOut({ scope: "global" })`; `changePassword` re-authenticates via `signInWithPassword` and invokes `supabase.auth.signOut({ scope: "others" })`; `changeEmail` re-authenticates and preserves Supabase double-confirmation (`email_change`).
  - **Open-Redirect Prevention**: `sanitizeRedirectPath()` restricts redirects to leading `/` (rejecting `//`, `\`, protocols) matching `ALLOWED_REDIRECT_PREFIXES` (`["/dashboard", "/transactions", "/budgets", "/onboarding", "/settings", "/reset-password"]`). Note: `/calculator` and `/guide` are not in `ALLOWED_REDIRECT_PREFIXES`, so logins initiated from those pages fall back safely to `/dashboard`.
  - **OTP & Callback Validation**: `verifySignupOtp`, `verifyRecoveryOtp`, and `verifyEmailChangeOtp` validate 6-digit format via `isValidOtpCode`; `/auth/callback` strictly whitelists `ALLOWED_OTP_TYPES` and validates origins via `resolveTrustedOrigin`.
- **Potential Issue (`SEC-04`, Low):**
  - In `src/app/(auth)/actions.ts:292-300`, when `signup` receives an empty `identities` array (existing email), it calls `dispatchSignupResend`. Needs staging verification to confirm that if an email is *already confirmed*, Supabase `resend` error handling returns the uniform neutral notice rather than surfacing an error.

### B. Authorization (`src/app/transactions/actions.ts`, `src/app/dashboard/actions.ts`, `src/app/budgets/actions.ts`, `src/app/(auth)/actions.ts`)
- **Verified Protections:**
  - `user.id` is never accepted from client payloads; all queries scope mutations/reads to server-resolved `user.id` alongside RLS.
  - `createTransaction`, `updateTransaction`, `deleteTransaction`, `updateBudget`, and `deleteCustomCategory` verify ownership and (for transactions) validate category visibility/type and return `"Transaction not found or you do not have permission to..."` when `.maybeSingle()` returns no row.
- **Confirmed Defect (`SEC-03`, Low):**
  - `deleteRecurringExpense` (`src/app/transactions/actions.ts:683-686`) executes `.delete().eq("id", id).eq("user_id", user.id)` without `.select("id").maybeSingle()`, silently returning `{ success: true }` when no matching row exists or belongs to another user (no data leak occurs due to `.eq("user_id", user.id)` and RLS, but state verification is inconsistent with `deleteTransaction`).
  - Live cross-user isolation tests between two test accounts on staging have **not** yet been run (listed in `docs/TESTING_REPORT.md`).

### C. Supabase & Database Security (`supabase/migrations/`)
- **Verified Protections (`20261109000000`, `20261111000000`):**
  - RLS is enabled on `profiles`, `budgets`, `categories`, `transactions`, and `recurring_expenses`.
  - `private.is_email_verified()` is defined as `SECURITY DEFINER` in non-exposed `private` schema with `set search_path = ''`, checking `auth.users.email_confirmed_at is not null`.
  - `validate_transaction_integrity()` trigger on `transactions` (`BEFORE INSERT OR UPDATE OF user_id, category_id, type`) blocks cross-user category linking and income/expense type mismatches at the PostgreSQL layer.
  - `profiles`, `budgets`, `categories`, and `transactions` policies specify `TO authenticated` and enforce `private.is_email_verified()` + explicit `WITH CHECK`.
- **Confirmed Issue (`SEC-01`, High — `20261117000000_recurring_expenses.sql`):**
  - `public.recurring_expenses` policies omit `TO authenticated`.
  - `UPDATE` policy (`lines 66-72`) omits an explicit `WITH CHECK (auth.uid() = user_id and private.is_email_verified() and ...)` clause.
  - Neither RLS nor a trigger enforces that `recurring_expenses.category_id` belongs to `user_id` (or is global `is_default = true and user_id is null`) or has `type = 'expense'`. Because `logRecurringExpenseAsTransaction()` passes `rec.category_id` into `transactions`, a manually forged API insert directly via PostgREST/Supabase client referencing an `income` category or another user's private `category_id` would succeed in `recurring_expenses` (and only later fail when logged into `transactions` or potentially expose another user's category name via FK checks).
  - **Verification Needed on Production/Staging:** Confirm via read-only `pg_policies` / `pg_proc` SQL query in Supabase Dashboard that no unexpected grants or permissive default policies exist on `public` or `private` schemas.

### D. Secrets & Environment Variables
- **Verified Clean:**
  - `git grep -n -E "service_role|SUPABASE_SERVICE"` returned **zero** matches across `src/` and `supabase/`.
  - `.env.example` defines only `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL`, and server-only `RESEND_API_KEY`, `CONTACT_TO_EMAIL`.
  - `.env.local` is untracked / ignored by Git (`git status` clean).
  - Resend credentials (`process.env.RESEND_API_KEY`, `process.env.CONTACT_TO_EMAIL`) are accessed strictly inside Server Action `src/app/contact/actions.ts`.

### E. Rate Limiting & Abuse Prevention (`src/lib/security/rate-limit.ts`, `src/lib/security/request-meta.ts`)
- **Confirmed Coverage (Updated for `DEC-003` Step A — Local):**
  - Unauthenticated / Auth IP-scoped (`getClientIpRateKey` using `x-vercel-forwarded-for` > `x-real-ip` > `x-forwarded-for`): `login` (`8/15m`), `signup` (`5/15m`), `verifySignupOtp` (`6/10m`), `resendVerificationEmail` (`5/15m`, `60s` min interval), `requestPasswordReset` (`5/15m`, `60s` min interval), `verifyRecoveryOtp` (`6/10m`), `resetPassword`/`changePassword`/`changeEmail` (`6/15m`), `verifyEmailChangeOtp` (`6/10m`), `submitContactForm` (`5/15m`).
  - Authenticated User-ID-Only (`getUserRateKey` after auth + email verification): `createTransaction`, `updateTransaction`, `deleteTransaction`, and `logRecurringExpenseAsTransaction` (`txMutationLimiter`: `30/60s`); `createCustomCategory` and `deleteCustomCategory` (`categoryMutationLimiter`: `20/5m`); `createRecurringExpense` and `deleteRecurringExpense` (`recurringMutationLimiter`: `20/5m`); `saveOnboardingBudget` and `startNewMonthFromPrevious` (`budgetMutationLimiter`: `10/5m`).
- **Remaining Limitations (`SEC-02` Step B — Deferred):**
  1. **Per-Instance In-Memory Store**: `const store = new Map<string, number[]>()` resets on cold starts and is not shared across concurrent Vercel Serverless Lambda instances (cross-instance Supabase RPC vs. Upstash Redis deferred to **Step B**).
  2. **Manual Runtime Verification**: Live Vercel edge forwarding (`x-vercel-forwarded-for` / `x-real-ip`) and absence of external spoofing proxies should be verified after deployment.

### F. Input Validation (`src/lib/security/auth-validation.ts`, `src/app/transactions/actions.ts`, `src/lib/contact/validation.ts`)
- **Verified Protections:**
  - Parameterized Supabase PostgREST queries throughout (no raw SQL string concatenation).
  - Strict UUID regex (`isValidUuid`), YYYY-MM-DD calendar date validation (`isValidCalendarDate`), positive amount parsing in integer paise (`rupeesToPaise`), payment source whitelist (`UPI`, `Cash`, `Card`), transaction type whitelist (`expense`, `income`), custom category name regex (`CATEGORY_NAME_REGEX`) and reserved-name check (`isReservedCategoryName`), and HTML escaping + formula-injection neutralization in CSV export (`src/lib/export/csv.ts`).
  - Contact form includes honeypot, minimum fill-duration check (`MIN_FILL_DURATION_MS`), and `escapeHtml` before rendering emails (`src/app/contact/actions.ts`).

### G. Privacy & Financial Data Protection
- **Verified Protections:**
  - Public routes (`sitemap.ts`, `robots.ts`, `json-ld.tsx`) contain zero user financial data.
  - `getDashboardData()` and `getBudgetAnalytics()` fail closed (`return null`) when unauthenticated or unverified.
  - `src/app/error.tsx` renders a generic recovery screen without leaking stack traces or DB internals; server actions return sanitized user-friendly error messages.
  - Note: Keep checking `console.error` calls in `src/` so logs never emit passwords, OTPs, tokens, or raw financial row payloads (currently `actions.ts` logs error categories/codes, not user passwords/OTPs).
