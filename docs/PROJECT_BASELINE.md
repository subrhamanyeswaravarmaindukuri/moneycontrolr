# MoneyControlr — Project Baseline

**Audit Snapshot Date:** 2026-12-14  
**Repository:** `moneycontroller` (`main` branch at commit `5cd7325`, clean working tree)  
**Production URL:** `https://moneycontrolr.site`  
**Active Users:** 7 real users in production (all existing behavior and data must be strictly preserved)

---

## 1. Technology Stack & Runtime Environment

| Component | Package / Version | Purpose |
| :--- | :--- | :--- |
| Framework | `next` (`^15.1.7`) | Next.js App Router (Server Components, Server Actions, Route Handlers) |
| UI Runtime | `react` (`^19.0.0`), `react-dom` (`^19.0.0`) | React 19 UI rendering |
| Language | `typescript` (`^5.7.3`) | Strict TypeScript (`strict: true`, `@/*` path alias to `./src/*`) |
| Styling | `tailwindcss` (`^3.4.17`), `clsx`, `tailwind-merge` | Utility-first styling (`#145C43` primary, `#EAF4EE` light background, `#FFFFFF` surface, `#252D29` text, dark mode support) |
| Auth & DB | `@supabase/ssr` (`^0.5.2`), `@supabase/supabase-js` (`^2.49.1`) | Cookie-based SSR auth and PostgreSQL + Row-Level Security (RLS) |
| Icons | `lucide-react` (`^0.475.0`) | UI iconography |
| Email Dispatch | Supabase Auth SMTP + Resend API (`RESEND_API_KEY` for contact form) | Auth emails & contact support messages |
| Deployment | Vercel (`https://moneycontrolr.site`) | Serverless Next.js hosting |

### Available NPM Scripts (`package.json`)
- `npm run dev` — `next dev -p 5000`
- `npm run build` — `next build`
- `npm run start` — `next start -p 5000`
- `npm run lint` — `next lint`
- `npm test` — Runs 7 Node native TypeScript test files (`node --experimental-strip-types tests/*.test.ts`)

---

## 2. Application Architecture & Route Inventory

### A. Public & Marketing / SEO Routes (Indexable when `NEXT_PUBLIC_SITE_URL` is configured)
- `/` (`src/app/page.tsx`) — Public landing page with product overview, Trust & Security section, JSON-LD.
- `/features` (`src/app/features/page.tsx`) — Detailed breakdown of student budgeting, rollover, recurring bills, and privacy.
- `/calculator` (`src/app/calculator/page.tsx` + `src/components/calculator/allowance-calculator.tsx`) — Public interactive Daily Allowance & 50/30/20 Calculator.
- `/guide` (`src/app/guide/page.tsx`) — Student Finance Help & Guides (allowance management, rollover, UPI/cash/card tracking, 50/30/20, FAQ).
- `/about` (`src/app/about/page.tsx`) — Product background & student finance purpose.
- `/contact` (`src/app/contact/page.tsx` + `src/app/contact/actions.ts`) — Public contact/support form with honeypot, fill-duration validation, IP rate limit, and Resend email dispatch.
- Metadata / Crawler Routes:
  - `/sitemap.xml` (`src/app/sitemap.ts`) — Exposes only the 6 public routes above when `getProductionSiteUrl()` returns a non-localhost production URL.
  - `/robots.txt` (`src/app/robots.ts`) — Allows public routes; disallows `/dashboard`, `/transactions`, `/budgets`, `/onboarding`, `/settings`, `/verify-email`, `/forgot-password`, `/reset-password`, `/auth/`, `/login`, `/signup`.
  - `/manifest.webmanifest` (`src/app/manifest.ts`) — PWA metadata & icons.

### B. Authentication & Recovery Routes (Excluded from indexing / `NOINDEX_ROBOTS`)
- `/login` (`src/app/(auth)/login/page.tsx`)
- `/signup` (`src/app/(auth)/signup/page.tsx`)
- `/verify-email` (`src/app/(auth)/verify-email/page.tsx`) — 6-digit OTP verification + resend flow.
- `/forgot-password` (`src/app/(auth)/forgot-password/page.tsx`) — Recovery email + OTP initiation.
- `/reset-password` (`src/app/(auth)/reset-password/page.tsx`) — Password update + global session revocation.
- `/onboarding` (`src/app/(auth)/onboarding/page.tsx`) — Initial monthly allowance, cycle dates, 50/30/20 setup for verified users without a budget.
- `/auth/callback` (`src/app/auth/callback/route.ts`) — Server route handling PKCE `code` exchange and `token_hash` verification (`signup`, `recovery`, `magiclink`, `email`, `email_change`, `invite`) with safe cookie propagation and open-redirect sanitization.

### C. Protected Authenticated Routes (`src/middleware.ts` + server-side `requireVerifiedUser()` / `loadVerifiedBudgetContext()`)
- `/dashboard` (`src/app/dashboard/page.tsx` + `src/app/dashboard/actions.ts`) — Live spending hero, remaining allowance, daily safe-to-spend, budget split card, recurring bills card, recent transactions, 1-click new monthly cycle rollover (`startNewMonthFromPrevious`).
- `/transactions` (`src/app/transactions/page.tsx` + `src/app/transactions/actions.ts`) — Full transaction ledger, filtering/search, edit/delete dialogs, CSV export (`src/lib/export/csv.ts`).
- `/transactions/new` (`src/app/transactions/new/page.tsx`) — Quick expense/income entry and custom category creation.
- `/budgets` (`src/app/budgets/page.tsx` + `src/app/budgets/actions.ts`) — 50/30/20 analytics, weekly velocity, daily spend chart, category breakdown, financial health score, 12-cycle history.
- `/budgets/summary` (`src/app/budgets/summary/page.tsx`) — Monthly cycle summary & history report view.
- `/settings` (`src/app/settings/page.tsx`) — Monthly budget editor, custom category manager, recurring expenses manager, light/dark theme toggle, password change, email change, and logout.

### D. Global Error, Loading & Navigation Components
- `src/app/layout.tsx`, `src/app/globals.css`, `src/app/error.tsx`, `src/app/loading.tsx`, `src/app/not-found.tsx`.
- Shared layout components: `navbar.tsx`, `footer.tsx`, `brand-logo.tsx`, `pwa-install-banner.tsx`, `quick-add-fab.tsx`, `theme-provider.tsx`, `theme-toggle.tsx`, `json-ld.tsx`.

---

## 3. Database Schema, Constraints & Security Architecture (`supabase/migrations/`)

Applied migrations (chronological):
1. `20261109000000_init_schema.sql` — Base tables (`profiles`, `budgets`, `categories`, `transactions`), `handle_new_user()` auth signup trigger, 14 seeded global categories (8 expense, 6 income), initial RLS policies.
2. `20261111000000_security_and_integrity_hardening.sql` — Creates `private` schema and `private.is_email_verified()` (`SECURITY DEFINER`, `set search_path = ''`), deduplication & unique indexes (`uq_categories_global_name_type`, `uq_categories_user_name_type`, `uq_budgets_user_cycle`), `set_updated_at()` trigger, length/range/non-negative check constraints, `validate_transaction_integrity()` trigger, and hardened `TO authenticated` + `private.is_email_verified()` RLS policies on `profiles`, `budgets`, `categories`, and `transactions`.
3. `20261117000000_recurring_expenses.sql` — Creates `public.recurring_expenses` (`amount` > 0, `payment_source`, `due_day` 1..31, `is_active`, `note`), indexes, `trg_recurring_updated_at`, and 4 user-ownership + email-verified RLS policies.

### Integer-Paise Financial Storage Convention
- All currency amounts (`budgets.monthly_allowance`, `transactions.amount`, `recurring_expenses.amount`) are stored as `bigint` integer **paise** (`100 paise = ₹1`) to avoid floating-point rounding errors.

---

## 4. Core Calculation Engines (`src/lib/`)

| Module | File | Responsibility |
| :--- | :--- | :--- |
| Core Budget Engine | `src/lib/calculations/finance.ts` | `calculateBudgetPeriod`, `calculateFinancialSummary`, `getBudgetPeriodStatus`, `paiseToRupees`, `rupeesToPaise`, `formatINR` |
| Deep Analytics | `src/lib/calculations/analytics.ts` | `calculateCategoryBreakdown`, `calculate503020Progress`, `calculateWeeklyBreakdown`, `calculateDailySpendSeries`, `calculateFinancialHealth` |
| Cycle History | `src/lib/calculations/cycle-history.ts` | `calculateMonthlyCycleHistory`, `isBudgetCycleExpired` (up to 12 billing cycles) |
| Recurring Engine | `src/lib/calculations/recurring.ts` | `calculateRecurringOverview`, `matchRecurringToTransactions`, due-day scheduling |
| Date / IST Utilities | `src/lib/date.ts` | `Asia/Kolkata` (`getTodayIST`, `formatYMD`, `getCurrentMonthBoundsYMD`, `getDaysBetweenInclusive`, `parseYMD`) |
| Shared Budget Context | `src/lib/budget-context.ts` | `loadVerifiedBudgetContext()` enforcing verified auth + loading active budget, cycle transactions, and recurring expenses |

---

## 5. Existing Features That Must Be Preserved

All of the following live production behaviors must remain intact across any audit fixes:
1. **Authentication & Verification**: Email/password signup + 6-digit OTP & magic-link email confirmation (`verify-email`, `/auth/callback`), login, forgot/reset password (OTP + recovery link), authenticated password change, double-confirm email change, logout, and fail-closed middleware guarding `/dashboard`, `/transactions`, `/budgets`, `/onboarding`, `/settings`.
2. **Onboarding & Budget Cycle Management**: New-user onboarding budget creation (`saveOnboardingBudget`), active IST cycle selection (`budgets`), and 1-click next-month rollover (`startNewMonthFromPrevious`).
3. **Daily Allowance & Rollover Math**: Dynamic recalculation of remaining daily safe-to-spend based on remaining balance across remaining days in the active cycle, stored in integer paise (`IST`).
4. **Transactions & Custom Categories**: Adding/editing/deleting expenses and income with payment source (`UPI`, `Cash`, `Card`), payment notes, custom user categories, search/filtering, and CSV export.
5. **Recurring Bills & Quick Logging**: Defining active monthly recurring expenses with `due_day` and logging a recurring bill directly into `transactions` (`logRecurringExpenseAsTransaction`).
6. **50/30/20 Analytics & Cycle History**: Category breakdown, weekly spending velocity, daily bar series, financial health score, and multi-cycle comparison.
7. **Public SEO, Calculator, Guides & Contact**: All 6 public routes, JSON-LD structured data, dynamic `sitemap.xml` / `robots.txt` / `manifest.webmanifest`, favicon/PWA assets, light/dark mode (`ThemeProvider`), and Resend-backed contact form.
