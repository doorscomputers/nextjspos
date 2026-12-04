# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

(A separate native Android app, "PCINET Inventory Count App" in `mobile/` (Expo), is used only for physical stock counts. It has its own surface; this record's platform is the web app.)

## Users

- **Primary (daily, heavy use):** cashiers selling at the counter and branch staff who handle stock transfers, receiving and physical counts. They work fast, often with a queue of customers waiting, mostly on desktop PCs with a keyboard and barcode scanner, sometimes on a slow or dropping internet connection.
- **Secondary:** branch managers and approvers (approving transfers, corrections and counts), office/accounting staff (purchases, prices, accounts payable/receivable, banks, reports), and the owner, who checks every branch, report and approval, often from a phone.
- Many users are not technical. The office speaks Taglish (Tagalog + English).

## Product Purpose

PCINET runs a multi-branch computer/IT retail business in the Philippines from one system: point of sale, inventory across all branches, transfers, purchasing, supplier returns, customer returns, serial numbers and warranty/service, accounting, banking, attendance and schedules, and around 70 reports.

Success means all four of these at once:
1. **Stock is always correct.** Every branch's system quantity matches the real shelf count, and nothing is ever posted twice or lost.
2. **Data entry is fast.** Staff fill and save every form with the keyboard alone, and pages never keep them waiting.
3. **Money and BIR records are exact.** Sales, cash counts, X/Z readings and accounting entries are correct and comply with BIR.
4. **The owner sees everything.** Any branch, report or pending approval is reachable from anywhere, including a phone.

## Positioning

The business built PCINET for itself instead of buying an off-the-shelf POS. It fits how this business actually works: one Main Warehouse buys stock and branches receive it through transfers, approvals follow the business's own roles, and stock posting is guarded against double posting (checked with formal TLA+ models). A daily per-branch physical count on Android phones ties the shelf back to the system.

## Operating Context

- Live in production every day across several branches. Every change ships to real users.
- Hosted on Vercel in Singapore (`sin1`), next to the Supabase PostgreSQL database in Singapore. These must stay in the same region.
- Times and business days follow Philippine time. Login can be restricted to scheduled office hours.
- Daily rituals: open and close cashier shifts, beginning cash, X and Z readings, cash denomination counts, one physical count per branch per day (the newest count wins), approving transfers, corrections and counts, and printed or exported reports (Print, PDF, Excel, sometimes by email).
- Internet at branches can be slow or drop. Submits must be safe to retry and must never create duplicate transactions.

## Capabilities and Constraints

- **Stack (existing):** Next.js 14 App Router, React 18, Tailwind CSS 4, DevExtreme 25.1 components, Prisma, NextAuth (JWT), PostgreSQL on Supabase. The mobile counting app uses Expo with EAS Update.
- **Multi-tenant:** all data is scoped by `businessId`, and branches are `BusinessLocation`s.
- **RBAC:** roles plus direct permissions. Menus, fields and actions are filtered by permission. Changes must not break existing users, roles or permissions.
- **Business rule:** only the Main Warehouse processes purchase orders.
- **Change policy:** minimal, verified changes only (type-check/build before shipping). No change may risk stock or money accuracy.
- **Terminology:** branch / location, transfer, inventory correction, physical count (session), X reading, Z reading, shift, SOD (separation of duties) settings, supplier return, customer return, serial number, Main Warehouse.

## Brand Commitments

- **Name:** "PCINET" is the product and business name on every screen, receipt and app. The older "Igoro Tech(IT) Inventory Management System" name in code and env defaults is legacy and should not be used in new UI.
- **Domain:** pcinet.shop.
- **Logo:** `public/logo.png` (original at `public/logo-original.png`).
- **Voice:** plain, simple words that non-technical staff understand. Clear labels and one clear error message per problem. Staff-facing notices may need a Taglish version.
- **Standing UI rules** (in `CLAUDE.md` and the owner's global instructions, binding on all work): keyboard-only data entry with shortcut keys shown on the buttons, mobile-responsive pages, dark mode support, good contrast (no dark-on-dark or light-on-light), tabs that look like tabs, and one shared data grid with top and bottom scrollbars, paging, and totals over all rows.

## Evidence on Hand

- A real production system with real users, branches and transaction history. The existing screens are the incumbent interface.
- Product and process docs: many `*.md` guides in the repo root and `docs/`. Plans and reviews live in `tasks/todo.md`.
- Screenshots: `screenshots/`, `dark-mode-screenshots/`.
- No customer testimonials, public metrics or marketing claims exist. Do not invent any.

## Product Principles

1. **Correct stock and money come before everything else.** A faster or prettier screen that risks a double posting or a wrong total is a failure.
2. **The keyboard is the main tool.** Every form flows search, then Enter, then quantity, then Enter, then the next item, then Ctrl+Enter to save, with no mouse needed.
3. **Built for the counter, not the demo.** Design for a busy cashier on a slow connection, and make every action safe to retry.
4. **The owner can verify anything.** Every number can be traced to its source (stock ledger, transaction, approval) and reached from a phone.
5. **Plain words, no surprises.** Non-technical staff should understand every label, status and error message without training.

## Accessibility & Inclusion

- Full keyboard operation of every form and action, with focus moving automatically to where the user types next.
- Readable contrast in light and dark mode.
- Usable on phones (owner, mobile counting) as well as desktop counters.
- Plain language, with Taglish where staff-facing communication needs it.
