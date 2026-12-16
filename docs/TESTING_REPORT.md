# MoneyControlr — Testing Report

**Baseline Test Date:** 2026-12-14  
**Git Commit:** `5cd7325` (`main`, clean working tree)

---

## 1. Tests Executed in This Session (Baseline Snapshot)

| Check / Command | Outcome | Observed Details |
| :--- | :--- | :--- |
| `npm test` | **PASS** (exit code `0`) | Executed all 7 suites (`node --experimental-strip-types tests/*.test.ts`):<br>- `tests/analytics.test.ts` — passed<br>- `tests/auth.test.ts` — passed<br>- `tests/categories-and-recurring.test.ts` — passed<br>- `tests/csv.test.ts` — passed<br>- `tests/finance.test.ts` — passed<br>- `tests/seo.test.ts` — passed<br>- `tests/theme.test.ts` — passed |
| `npx tsc --noEmit` | **FAIL** (exit code `1`) | Failed solely with `TS6053` file-not-found errors against stray parent directory packages in `C:/Users/ippvl/node_modules/@types/{draco3d,offscreencanvas,react-reconciler,stats.js,three,webxr}/index.d.ts`. Zero application source errors reported. |
| `npx tsc --noEmit --typeRoots ./node_modules/@types` | **PASS** (exit code `0`) | Completed cleanly with zero output / zero TypeScript diagnostics across `src/`. |

---

## 2. `DEC-002` Before / After Verification (`2026-12-15`)

| Run | Command | Outcome | Observed Details |
| :--- | :--- | :--- | :--- |
| Before Fix (Repro) | `node --experimental-strip-types tests/finance.test.ts` | **FAIL** (`25/34`, exit code `1`) | All 20 existing tests passed; 9 of 14 new `DEC-002`/`KI-01` assertions failed cleanly showing inflated `todaySpendingLimit` and understated `overspentAmountToday`. |
| After Fix | `node --experimental-strip-types tests/finance.test.ts` | **PASS** (`34/34`, exit code `0`) | All 34 assertions passed (`100%`), including partial-deficit-today (`₹0.10`), pre-exhausted-before-today (`₹0`), Day-1 full-budget overspend (`₹1,000`), `remainingDays = 0` safety guard, and income + rollover scenarios. |
| After Fix (Suite) | `npm test` | **PASS** (exit code `0`) | All 7 suites (`finance`, `analytics`, `csv`, `auth`, `seo`, `categories-and-recurring`, `theme`) passed `100%`. |
| After Fix (Types) | `npx tsc --noEmit --typeRoots ./node_modules/@types` | **PASS** (exit code `0`) | Zero TypeScript errors across `src/`. (Unpinned `npx tsc --noEmit` fails with `TS6053` due to parent `C:/Users/ippvl/node_modules/@types` leakage; tracked under `DEC-004`.) |
| Final Verification (Build, Sandboxed) | `npm run build` | **FAIL** (exit code `1`) | Sandbox blocked reading external parent `C:\Users\ippvl\node_modules\buffer\index.js` (`EPERM: operation not permitted`, outside workspace). |
| Final Verification (Build, Full Local) | `npm run build` | **PASS** (exit code `0`) | Compiled cleanly (`5.5s`), passed Next.js type/lint checks, generated all `19/19` static pages and all dynamic routes with zero errors (`First Load JS shared: 103 kB`, `Middleware: 95 kB`). |

---

## 3. `DEC-001` Local Verification (`2026-12-15`)

| Check / Command | Outcome | Observed Details |
| :--- | :--- | :--- |
| `npm test` | **PASS** (exit code `0`) | All 7 suites passed (`finance.test.ts` 34/34, `analytics`, `csv`, `auth`, `seo`, `categories-and-recurring`, `theme`). |
| `npx tsc --noEmit --typeRoots ./node_modules/@types` | **PASS** (exit code `0`) | Zero TypeScript diagnostics across `src/`. |
| `npm run build` (Sandboxed) | **FAIL** (exit code `1`) | Sandbox blocked reading external parent `C:\Users\ippvl\node_modules\buffer\index.js` (`EPERM: operation not permitted`). |
| `npm run build` (Full Local) | **PASS** (exit code `0`) | Compiled cleanly (`13.2s`), passed Next.js lint & type checks, generated all `19/19` static pages and dynamic routes cleanly. |
| Production DB Migration Execution | **Not Run (By Design)** | Local migration `supabase/migrations/20261215000000_harden_recurring_expenses.sql` has not yet been applied to Supabase (awaiting manual approval/run). |

---

## 4. `DEC-004` Local Verification (`2026-12-15`)

| Check / Command | Outcome | Observed Details |
| :--- | :--- | :--- |
| `npx tsc --noEmit` (Plain) | **PASS** (exit code `0`) | Completed cleanly with zero errors after adding `"typeRoots": ["./node_modules/@types"]` to `tsconfig.json` `compilerOptions`. |
| `npm test` | **PASS** (exit code `0`) | All 7 suites passed (`finance.test.ts` 34/34, `analytics`, `csv`, `auth`, `seo`, `categories-and-recurring`, `theme`). |
| `npm run build` (Sandboxed) | **FAIL** (exit code `1`) | Still fails inside sandbox due to external parent-directory `C:\Users\ippvl\node_modules\buffer\index.js` `EPERM: operation not permitted`. |
| `npm run build` (Full Filesystem) | **PASS** (exit code `0`) | Compiled cleanly (`14.3s`), passed Next.js type & lint checks, generated all `19/19` static pages and all dynamic routes (`First Load JS shared: 103 kB`, `Middleware: 95 kB`). |

*Note: No ESLint configuration was added under `DEC-004`, and no commit, push, or deployment has occurred.*

---

## 5. `DEC-003` Step A Local Verification (`2026-12-16`)

| Check / Command | Outcome | Observed Details |
| :--- | :--- | :--- |
| `npm test` | **PASS** (exit code `0`) | All 7 suites passed (`tests/auth.test.ts` includes new `resolveClientIpFromHeaders` precedence/spoofing/whitespace/multi-IP assertions, `getUserRateKey` user isolation, sequential `tx-write` burst tests, and `budgetMutationLimiter` threshold + 5-min window recovery tests). |
| `npx tsc --noEmit` | **PASS** (exit code `0`) | Completed cleanly with zero TypeScript diagnostics across `src/`. |
| `npm run build` (Full Filesystem) | **PASS** (exit code `0`) | Compiled cleanly (`19.2s`), passed Next.js lint & type checks, generated all `19/19` static pages and all dynamic server routes (`First Load JS shared: 103 kB`, `Middleware: 95 kB`). |

*Note: Zero DB changes, commits, pushes, or deployments occurred; **Step B** (shared cross-instance store) remains deferred.*

---

## 6. Checks Not Executed in This Phase (Pending Next Approvals / Staging Phase)

- `npm run lint` — Not run in this session (historically prompts interactively without a committed ESLint config).
- **Live Staging Auth & Cross-User RLS Verification** — Two-account authorization testing (`User A` vs `User B` on budgets, transactions, categories, `recurring_expenses`) and `signup` already-confirmed anti-enumeration behavior have not been run against a live/staging Supabase instance.
