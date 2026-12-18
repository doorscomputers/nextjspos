# Data fix: GRN-202612-0008 wrong supplier BRIDGE -> ADECS (2026-12-18)

Findings (live DB, read-only, Main Warehouse = location 1):
- GRN-202612-0008 (id 382) / PO-202612-0007 (id 379), supplier BRIDGE (60). Approved 03:24.
- SR-202612-0001 (id 16) CANON 71S BLACK (var 728) -16 and SR-202612-0002 (id 17) CANON 71S CYAN (var 727) -16, both approved.
  Stock now 728 = 11, 727 = 25. Before the SRs (= right after GRN): 728 = 27, 727 = 41. No sales/moves since.
- The SR approval also took ₱10,384 off BRIDGE's OLDEST bill (AP #2, PO-202512-0002), not this GRN's bill,
  and made 2 "supplier_return_credit" payments: PAY-202612-0001 (₱4,784), PAY-202612-0002 (₱5,600).
- RET-000001 (purchase return id 1, 8 items, ₱43,409.28) is PENDING: never changed stock or AP. No debit note.
- GRN also set "last supplier" = BRIDGE on the 8 product variations (644-647, 725-728).
- No journal entries, no serial numbers involved.

Plan (one SQL transaction, all or nothing):
- [x] Delete RET-000001 (items cascade)
- [x] Delete SR 16, 17 (items cascade) + their 2 stock_transactions + 2 product_history rows
- [x] Put stock back: var 728 11 -> 27, var 727 25 -> 41
- [x] Undo AP #2 credit: paid 57,056.549 -> 46,672.549, balance 126,177.451 -> 136,561.451 (stays "partial")
- [x] Delete payments PAY-202612-0001 and PAY-202612-0002
- [x] Change supplier 60 -> 1 (ADECS) on purchase 379, GRN 382, AP #375, and last-supplier on 8 variations
- [x] Verify: stock = GRN balances, AP #375 under ADECS ₱43,409.28, nothing left pointing at deleted rows

## Review (done 2026-12-18, owner approved)
Ran as one guarded DO block (aborts if stock/AP/status differed from what was inspected).
Verified after: stock 727 = 41, 728 = 27 (matches last ledger balance); SR 16/17, RET-000001, PAY 13/14 gone;
AP #2 back to 46,672.549 paid / 136,561.451 balance (partial); PO-202612-0007, GRN-202612-0008 and AP #375
(₱43,409.28) now ADECS; 8 variations last supplier = ADECS. No code changed.

# Count history report + fraud flags (2026-12-11)

Trigger: A4TECH FG1012 KBM COMBO WIRELESS BLACK, Main Warehouse, -1 "Inventory Correction" on Dec 4.
Findings (live DB, read-only): correction #721 by Jheiron 4:22 PM, reason "beginning_inventory", remarks "office use",
approved by PCT 4:24 PM. Mobile count session #7 (Main Warehouse) was OPEN since 4:15 PM; the item was counted 4:35 PM = 1 (matched
only because the system was lowered 13 min before). Same pattern in session #2 (6 corrections by Jheiron while counting).
No other session has this. Main Warehouse was never counted for this item before (Excel uploads only covered Tuguegarao/Bambang).
Root cause of "no record": the Excel upload saves NOTHING per item when the count matches (only an audit-log list of product IDs).

- [x] 1. Excel upload: matched items are now saved per item (branch, item, qty) in the upload's audit log (`metadata.counted`).
      Changed from plan: 0-difference corrections would have added ~900 rows per upload to the Inventory Corrections list.
- [x] 2. New page "Count History" (own page + sidebar item, not a tab, because it covers more than app counts), same CountGrid
      (paging, top scrollbar, export). Filters: item name/SKU, date from–to, branch. One row per counted item from:
      mobile count lines (session #, counted by, counted qty, system qty at count, difference) + Excel upload records + manual corrections.
      Same permission as the Mismatch Report.
- [x] 3. Red flag column: "Correction made while a count was open at this branch" (yes/no, highlighted red), plus the remarks and approver.
- [x] 4. (Owner approved) Block manual Inventory Corrections at a branch while its count session is open — counters fix it in the session instead.
- [x] 5. Type-check, lint, commit, push.

## Review
- Count History (`/dashboard/physical-count-sessions/history`): mobile counts + Excel uploads (old matched uploads recovered from
  the 38 audit logs; qty = stock-history balance at upload time) + manual corrections. Filters: item/SKU, branch, dates.
  Tab "Red flags" = corrections made or approved while that branch was being counted.
- Lock (`src/lib/countInProgress.ts`): while a branch has a count open or sent back, create / approve / bulk-approve correction and
  both Excel imports at that branch return 409 with the reason.
- Checked against live data (read-only): FG1012 shows 7 records incl. correction #721 flagged "during count #7"; Main Warehouse
  1 year = 781 rows, 10 red flags (count #2: 6, count #7: 4). All branches 1 year = 4,435 rows in ~0.2 s.
- Type errors: same as before (old ones only). Lint: same 17 old `any` errors, none in new files.
- Live: master fd380188 deployed READY on pcinet.shop (sin1), no runtime errors after. Menu row `physical_count_history`
  (id 231) added after the deploy for the same 4 roles as the Mismatch Report (role ids 1, 8, 14, 94); setup script does the same.

# Viber summary of count sessions (2026-12-06)

Goal: no more opening each session and copy-pasting. One tab gives ready-to-paste Viber text per count session for the chosen day.

- [x] `src/lib/countSessionReview.ts`: add `startedAt` / `submittedAt` of the session to each Mismatch Report row (all 3 users of the report pick fields by name, so nothing else changes; the phone report stays blind).
- [x] `src/app/dashboard/physical-count-sessions/mismatch/page.tsx`: new 4th folder tab "Viber message". Uses the same Branch + Date filters. One message box per session, same wording as today; "match sa System Count" when all items match, otherwise the list of mismatched items (System / Counted / difference). Buttons: Copy (per session) and Copy all (Alt+C).
- [x] Type-check (no new errors), lint OK, commit, push.

## Review
- Previewed with live data for 2026-12-06: #12 Bambang 21 items, #13 Tuguegarao 23, #14 Main Warehouse 16 — all match, same times as the sessions list.
- No database or permission change. Same access as the Count Mismatch Report.

# Critique fix 5 of 5: final check of the TEST copy (2026-12-06)

- [x] Independent final review of the whole test page vs live (steps 1-4). Verdict: no crash, lost-sale or wrong-total bug.
- [x] Fixed: AR Pay count badge lost `relative` (would float away from the button).
- [x] Fixed: F8 fill used Math.ceil, so 31451.760000000002 became 31451.77 (1 centavo too much). Now Math.round.
- [x] Fixed: flash highlight cleared when a line is removed (index shift).
- [x] Fixed: after New Customer closes (create, Cancel or Esc), the cursor returns to the search box and any form error is cleared.
- [x] Fixed: focus rings no longer clipped in cart rows; "+ Serial no." button stays white (it went tan on hover through the theme token).
- [x] Checks: type errors 7 = live, lint counts = live, design detector = only the 2 old 10px labels.

## Review
- Not tested in a browser with a real login (local logins rejected). Owner tests on /dashboard/pos-test before anything goes to the live POS.
- Known and NOT changed: at phone width the POS (live and test) does not fit (finding F32); phones/tablets use /dashboard/pos-tablet.
- Known LIVE bug (not changed yet): with a regular % discount, paying exactly the shown total is refused in about 46% of cases (simulation of 200,000 sales; e.g. 3636.32 x 2 less 6% = 6836.2816, shown 6836.28). Senior/PWD is not used (hidden by setting enableSeniorPwdDiscount).
- Test page now uses the SAME rule as the server (refuse only if more than 1 centavo short): 0 refusals of exact shown amounts in 500,000 simulated sales; a real shortfall is still refused. Red "Short" uses the same rule.

# Critique fix 4 of 5: readable, keyboard-only New Customer form, on the TEST copy (2026-12-06)

Only `src/app/dashboard/pos-test/page.tsx`. Live POS not touched.

- [x] F26: the 4 labels were `text-white` on a white dialog (invisible). Now gray-800 (light) / gray-100 (dark), linked to their fields.
- [x] Cursor starts in Customer Name; Up/Down move between fields (Address only at its first/last line); Ctrl+Enter = Create; Esc = Cancel. Enter never submits. Key chips on both buttons + hint line.
- [x] Errors ("Customer name is required", "already exists", server error) now show inside the dialog; the old page banner sat behind the dialog. An old error is cleared when the dialog opens.
- [x] Double-submit guard (ref) + "saving" state on the Create button, so a double click or held Ctrl+Enter cannot create two customers. A name of only spaces now counts as empty.
- [x] Create button uses `variant="success"` (project rule).
- [x] Type-check + lint: same as live.

# Critique fix 3 of 5: calm, grouped toolbar, on the TEST copy (2026-12-06)

Only `src/app/dashboard/pos-test/page.tsx`. Live POS not touched.

- [x] F6: the 11 solid rainbow buttons become white outline buttons with grey borders. Colour only where it has a meaning: Cash In green (money in), Cash Out red (money out), Hold amber.
- [x] Grouped with thin dividers: Sale (Hold, Retrieve, Save Quote, Load Quote, Package) | Cash (Cash In, Cash Out, Float Out, X Read) | Customer (AR Pay, Exchange).
- [x] Key chips readable on white buttons (new `light` option on the Kbd chip; the coloured Complete Sale chip is unchanged). AR count badge red-500 to red-700.
- [x] Proof that only looks changed: every button's onClick, title, disabled rule and key are identical to the live page (script compared the toolbar code with colour classes removed: 0 differences).
- [x] Type-check + lint: same as live. Mock screenshot checked (empty cart and items-in-cart states).

## Review
- Order changed inside the row (grouped by task); keys are unchanged, so keyboard users are not affected. Mouse users will see buttons in new places.
- Emoji icons left as they are (separate finding F19, not in the top 5).

# Critique fix 2 of 5: compact cart, new scan stays in view, on the TEST copy (2026-12-06)

Only `src/app/dashboard/pos-test/page.tsx`. Live POS not touched. Layout and colour classes only; cart maths, quantity, discount, remark and serial handlers unchanged.

- [x] Step 1 independent review: fix any real bug it finds first.
- [x] F12: each cart line becomes a flat compact row (no gradient card, no big shadow): name + badges on top; under it on ONE line: price × qty, Discount %/₱ + amount, Serial button; on the right − qty +, line total, remove. Remark input still appears when a discount type is picked.
- [x] F12: −/+ become neutral outline buttons (red/green there broke the One Meaning Rule); remove icon red-700; active discount orange-500 → orange-700 (white text readable).
- [x] F13: after a scan/add, the added or increased line scrolls into view and flashes light blue for about 1 second.
- [x] Empty cart: smaller, so it does not take half the screen.
- [x] Money on cart lines uses tabular numbers.
- [x] Type-check + lint vs live copy, diff review, commit, push branch.

## Review
- Step 1 review (independent): no double-post, no stale closure, API payload unchanged. Fixed on the test page: (1) payment check now compares whole centavos (F8 could fill 31451.76 and still get "Insufficient payment" on ~0.8% of percentage-discount sales; the server already allows 0.01); (2) shortcuts are ignored while a Salesperson/Category list is open (Ctrl+Enter could complete the sale behind the list); (3) Hold no longer clears Category (same as Salesperson).
- Same centavo bug exists in the LIVE POS (typed exact amount can be refused). Not changed there yet; flagged to owner.
- Cart: row height ~170px -> ~71px (mock at 1366 wide: 7 lines visible instead of 3). Only classes/layout moved; quantity, discount, remark, serial and remove handlers unchanged. Removed the duplicate unit-name chip next to +/- (the unit is already shown after the quantity).
- New scans/increments scroll into view and flash light blue for 1 s.
- Checks: type errors 7 = live; lint rule counts identical to live.


# Critique fix 1 of 5: faster, safer pay step, on a TEST copy (2026-12-06)

From `/impeccable critique pos` (score 21/40). Owner chose: speed first, test copy first, top 5 only, one at a time.
The live POS (`src/app/dashboard/pos/page.tsx`) is NOT touched in this step.

- [x] New test page `src/app/dashboard/pos-test/page.tsx` = exact copy of the live POS (same sale, stock, payment, shift, offline-queue code). Reached by URL `/dashboard/pos-test` only, no menu item. Note: it saves REAL sales, like the live POS.
- [x] F2: move the existing payment checks (not enough payment, digital method, cheque no./bank, credit customer, Senior/PWD ID) to run BEFORE the confirm pop-up. Same checks, new order only.
- [x] F2: under TOTAL, show "Short: ₱X" in red when payment is less than the total (today it shows "Change: ₱0.00").
- [x] F1 (owner: only for unusual sales): pop-up shows only for a credit sale, any discount (sale or line), or change of ₱1,000 or more; it shows Total / Paid / Change and the reason. Normal paid sales go straight through.
- [x] F3 (owner: keep both): Salesperson and Category are no longer cleared after a sale.
- [x] F3: Alt+P opens the Salesperson list, Alt+C opens the Category list (arrow keys + Enter pick, then focus returns to search). Key chips on both labels.
- [x] F4: F8 = Pay: jumps to Cash Amount, fills in the total if empty and selects it so the cashier can type over it; Enter in Cash Amount = Complete Sale (same button, same checks). Key chip on the label.
- [x] Hint line: add F8, Alt+P, Alt+C.
- [x] Type-check + lint (test page must add no new error kinds vs the live copy), diff review vs live page, commit, push branch (not master).

Keys checked free: F8, Alt+P, Alt+C (used now: F2, F3, F5, F6, F7, Ctrl+S, Ctrl+Enter, Alt+I, Alt+O).

## Review
- New `src/app/dashboard/pos-test/page.tsx`, a copy of the live POS. The diff vs the live page is 171 lines, all listed above; the sale, stock, shift and offline-queue code is unchanged.
- Pop-up: now asked only AFTER every payment check passes, and only for credit / discount / change of ₱1,000 or more. A "not enough payment" error now shows straight away, with no pop-up first.
- Salesperson and Category are kept after a sale, both in the normal path and in the "sale went through after an error / queued offline" path. Hold still clears Category (a held sale keeps its own).
- Alt+P / Alt+C open the lists (Radix Select controlled `open`, checked in the Radix docs); after a pick, focus goes back to the search box. F8 presses the new "Pay F8" button: if Cash is empty it fills in the amount still due (rounded up to the centavo), then selects it. Enter in Cash Amount presses the real Complete Sale button (same checks, repeat guard).
- "Change: ₱0.00" becomes a red "Short: ₱X" once some payment is entered but not enough. The line uses tabular numbers.
- Checks: type errors 7 = 7 (same as live), lint errors 94 + 3 warnings = identical rule counts, design detector: only the 2 old 10px labels.
- Not browser-tested here: local logins are rejected (local DB is a production copy). The owner tests on `/dashboard/pos-test`.
- The live POS is NOT changed.

# Tablet POS page, without touching the live POS (2026-12-05)

Owner: the live POS must not be put at risk. Build a separate tablet/phone POS page and leave `src/app/dashboard/pos/page.tsx` unchanged.

Checked first: production (Vercel project `nextjspos`) deploys `master` (8b76d55c). None of the POS changes from steps 1-4 are on master; they live only on `tier2-security-fixes`.

- [x] Independent bug review of the steps 1-4 POS changes (diff vs master) before anything is merged; fix any real bug found.
- [x] New page `src/app/dashboard/pos-tablet/page.tsx`: a copy of the POS page (same sale, stock, payment, offline-queue and shift logic, same API calls), so no new money logic is written. Only layout/touch classes differ:
  - header, search row, customer row and footer wrap instead of running off screen;
  - search box min width = 22rem or the full row, whichever is smaller;
  - tablets (768px+): cart left, payment right; phones (<768px): cart on top, payment below, area scrolls;
  - payment dialog 1 column on phones, 2 from 768px;
  - bigger touch targets on touch screens (cart +/- buttons, customer row pickers);
  - "Access Restricted" card full width up to 500px.
- [x] Sidebar: one new menu item "Point of Sale (Tablet)" under POS & Sales, same permission and same menu key as the normal POS (same people see it). No other sidebar change.
- [x] Type-check + lint both pages (new page must add no new error kinds beyond the copied file's old ones), commit, push (branch only, not master).

## Review
- Review (separate reviewer, unanchored): no blockers in the steps 1-4 POS changes: no double sale, no stale-cart scan, no crash, no hooks or ASI problem, no new type errors. Two small fixes applied to the POS on this branch: holding Ctrl+Enter no longer re-presses Complete Sale (`e.repeat` guard), and Ctrl+S works with Caps Lock on.
- New `src/app/dashboard/pos-tablet/page.tsx`: copy of the POS. Proven by diff: apart from a header comment and the component name, every difference is a className (layout/touch size). Sale, stock, payment, shift and offline-queue code is identical.
- Sidebar: one new child "Point of Sale (Tablet)" with the same menu key `point_of_sale` and permission `SELL_CREATE` as the POS. Active-menu check uses exact paths, so the two items do not both highlight.
- Checks: POS 7 type errors / 94 lint errors (same as before); tablet page 7 / 94 (identical copy); Sidebar 2 / 8 (same as before).
- Nothing merged to master: production is unchanged. Not browser-tested here (local dev uses the production DB).
- Known: Begin Shift still sends the cashier to the normal POS; open the tablet POS from the menu.


# POS document, step 5 of the audit (2026-12-05)

Write `DESIGN.md` (design rules for people and AI) from the code that is live now. No app code changes.

- [x] Scan the design sources: `globals.css` theme, Button / Input / Card components, the most-used Tailwind colours, radii and shadows across `src/`.
- [x] Owner chose: big idea "The Busy Counter", main blue named "Counter Blue", theme bugs recorded now and fixed in a later step.
- [x] Write `DESIGN.md` (tokens + Overview, Colors, Typography, Layout, Elevation & Depth, Shapes, Components, Do's and Don'ts) and `.impeccable/design.json` (colour ramps, shadows, 9 sample components).
- [x] Commit and push.

## Review
- DESIGN.md records the real system: Tailwind v4 colours (blue-600 Counter Blue, green go, red stop, amber check, grey ink), Inter type scale, 8px corners (12px cards), 2px borders, soft shadows, shortcut-key chips, POS header and shared data grid.
- Two theme bugs found and recorded (not fixed yet): (1) shadcn tokens in `globals.css` hold bare HSL numbers, so `bg-primary`, `text-muted-foreground` (253 uses) and similar do not render their colour; (2) `--font-sans` points at the never-loaded Geist font while Inter is loaded as `--font-inter`. Fix both in the polish step, then check pages.


# POS optimize, step 4 of the audit (2026-12-04)

Only file: `src/app/dashboard/pos/page.tsx`. No sale/stock/money logic changes.

Found:
- The barcode-scanner listener keeps its typing buffer and the time of the last key in React state. Each key pressed anywhere on the page sets that state, so the whole 4,900-line page redraws, and the listener is removed and added again. Typing in the search box costs 2 full redraws per letter instead of 1.
- Hidden bug from the same code: after a pause, the "clear buffer" only takes effect on the next redraw. So pressing Enter in a box that does not handle Enter itself (for example after typing a slow "100" in the discount box) sends the last character ("0") as a fake scan. That can open the product dropdown, or add a product whose name matches that one letter.
- The product grid filter (`filteredProducts`) runs over every product on every redraw, even when the search and category did not change.

Plan:
- [x] Scanner buffer and last-key time move to `useRef` (no redraw per key). The listener is registered once (it re-registers only when a dialog opens or closes) and always calls the latest `handleBarcodeScanned` through a ref, so it never uses an old cart.
- [x] Clear the buffer immediately after a pause (>100 ms), so a slow human Enter never fires a fake one-letter scan. Real scanners type in a few ms per key, so they still work exactly as before.
- [x] Wrap `filteredProducts` in `useMemo` (recomputed only when products, category or search change) and lower-case the search once instead of 3 times per product.
- [x] Not doing now: splitting the page into smaller memoised parts. That is a big rewrite of a live sales screen, and the two fixes above remove the per-key cost that the audit flagged.
- [x] Type-check + lint (keep 7 / 94 old counts), commit, push.

## Review
- Scanner buffer and last-key time are now refs: a key press no longer redraws the page. Typing in the search box: 2 full redraws per letter -> 1. Keys pressed outside a text box: 1 redraw -> 0. The listener stays registered (re-added only when the payment or serial dialog opens or closes) and calls the newest `handleBarcodeScanned` through a ref.
- Fake-scan bug fixed: after a pause the buffer clears at once, so a slow Enter no longer sends the last letter as a scan. Scanner input (a few ms per key) works the same; Enter in the search box still goes through the search box's own handler only.
- `filteredProducts` is memoised on products, category and search.
- Page split not done (too large a change for a live screen).
- Type-check: same 7 old errors. Lint: same 94 old errors, warnings 4 -> 3. Not browser-tested (dev server uses the production DB).


# POS colorize, step 3 of the audit (2026-12-04)

Only file: `src/app/dashboard/pos/page.tsx`. Same colours, a shade darker where text was too faint (WCAG AA: 4.5:1 normal text, 3:1 large text).

- [x] Hold button: white on amber-500 (2.1:1) -> amber-700 (5.0:1), hover amber-800.
- [x] Header chips: branch green-500 (2.3:1) -> green-700 (5.0:1); Offline red-500 (3.8:1) -> red-700; Online chip darker blue.
- [x] Header small labels (Last Sale, Today's Sales, Shift): blue-200 (3.6:1) -> blue-50 (4.7:1+); sales box tint darker so the labels pass inside it too.
- [x] Cart badges FREE / SERIAL: green-500 / blue-500 -> green-700 / blue-700; qty "+" button green-500 -> green-600 (large text, 3.3:1).
- [x] Cash In / Float direction banners: green-600 / amber-600 (3.2-3.3:1) -> green-700 / amber-700 (light and dark mode).
- [x] Faint grey text on white (empty cart, empty lists, notes, struck-through old price): gray-400 (2.5:1) -> gray-500 (4.8:1).
- [x] Type-check + lint, commit, push.

## Review
- 19 class changes, colours only. Measured (Tailwind v4 values): white on amber-700 5.0, green-700 4.95, red-700 6.4, blue-700 6.8, green-600 3.2 (large "+" only), gray-500 on white 4.8, blue-50 on header blue 4.8-6.3. All pass WCAG AA.
- Disabled "Credit sale" label left grey on purpose (disabled controls are exempt).
- Type-check: same 7 old errors. Not browser-tested (dev server uses the production DB).


# POS clarify, step 2 of the audit (2026-12-04)

Only file: `src/app/dashboard/pos/page.tsx`. Words and labels only; no behaviour change.

- [x] Every toolbar button shows its key: Save Quote F2, Load Quote F3, Retrieve F6, Exchange F7, Cash In Alt+I, Cash Out Alt+O. "Save"/"Load" renamed "Save Quote"/"Load Quote" (they were unclear).
- [x] One hint line under the search box listing the keys (Enter, arrows, *5 qty, Ctrl+S, F2/F3/F5/F6/F7, Alt+I/O, Ctrl+Enter). Search placeholder shortened (the hint line now carries the keys).
- [x] Header: business name from the account (session) instead of hard-coded "PciNet Computer / Trading and Services".
- [x] Remove the fake "Terminal #1" chip (there is no terminal number in the system; the branch chip already shows where you are).
- [x] Type-check + lint, commit, push.

## Review
- Keys shown as small chips on Save Quote, Load Quote, Hold, Retrieve, Exchange, Cash In, Cash Out, and Complete Sale; same keys in each button's tooltip.
- Key-hint line under the search box (linked to the search box for screen readers).
- Header shows the business name from the login session (falls back to PCINET until the next login). "Terminal #1" removed (owner approved).
- The search/toolbar row may now wrap to a second line instead of squeezing the search box (min 22rem) when the screen is narrow.
- Type-check: same 7 old errors. Lint: same 94 old issues. Not browser-tested (dev server uses the production DB).


# POS hardening, step 1 of the audit (2026-12-04)

Audit: `.impeccable/audit/2026-12-04T01-54-01Z__src-app-dashboard-pos-page-tsx.md`. Only file touched: `src/app/dashboard/pos/page.tsx`. No sale/stock/money logic changes.

- [x] F-keys + Alt+I/O work while typing in the search box (or any box); F5 never reloads the page (no lost cart). When another popup is open, F-keys do nothing (but F5 still can't reload).
- [x] Ctrl+Enter = COMPLETE SALE (presses the real button, so it uses the same checks; does nothing while disabled/processing). Key shown on the button; F5 shown on Hold.
- [x] Info pop-ups that stop scanning become small notices (toast): sale completed, held/retrieved, *qty set, cash in/out recorded, quotation loaded/deleted, customer created, and their error messages. Kept as pop-ups on purpose: "sale in progress" lock, sale failed/queued, invalid shift, and all "are you sure?" confirms.
- [x] Payment, Senior/PWD, reference boxes get real labels for screen readers.
- [x] Red error banner is announced (role="alert").
- [x] Header clock ticks every second (own tiny component; the page does not redraw).
- [x] Type-check (same 7 old errors before/after, none new) + lint (no new issues), then commit and push. `next build` skipped: the dev server was running on the same .next folder.

## Review
- Only `src/app/dashboard/pos/page.tsx` changed. No sale, stock or money logic touched.
- Ctrl+Enter clicks the real COMPLETE SALE button, so it runs exactly the same checks (disabled when cart empty or while processing, duplicate-sale lock unchanged).
- Ctrl+Enter in the search/customer box no longer also adds an item/customer (those Enter handlers now ignore Ctrl).
- F-keys are ignored while any popup is open; F5 is always blocked from reloading.
- Kept as pop-ups on purpose: invalid shift, sale in progress, sale failed/queued/maybe processed, all confirms.
- Not tested in a browser: the local dev server points at the production database and POS needs an open shift. Test on a branch PC: F5 in search box -> Hold opens; Ctrl+Enter -> sale completes; clock ticks.

# Mobile count: counts from earlier days are locked (2026-11-28)

- [x] Rule isPastDayCount (Philippine day) in src/lib/mobileCountRules.ts + 2 tests (9/9 pass).
- [x] Sync refuses edit/delete of a line or unknown item counted on an earlier PH day ("Counted on an earlier day: locked. Add a new count instead."). Unchanged re-uploads still accepted. New counts always allowed.
- [x] Phone: Edit/Delete hidden on earlier-day lines (lock note shown); unknown item delete blocked.
- [x] Build OK, APK rebuilt.

# Mobile count: add more after Submit + Counted report on the phone (2026-11-28)

- [x] Join route: a SUBMITTED (not yet approving/approved) count can be reopened -> status open, submittedAt/By cleared. Row lock + approve's atomic claim keep it race-safe.
- [x] Phone: "Add more counts" button on the main screen and the counting screen when submitted (confirm dialog).
- [x] API GET /api/mobile/count/report?from&to[&format=xlsx|pdf] - branch of the phone token only, blind (counted qty, never system qty), max 93 days.
- [x] Phone: "Counted report" screen - Today / Yesterday / Last 7 days / This month chips, From/To dates, totals, list, Excel + PDF (download with token, open/share sheet).
- [x] expo-file-system + expo-sharing added; type-check app + server, build OK, APK rebuilt.

## Review
Reopening reuses the existing join flow (same as "sent back"). The report reuses getMismatchReport so the counted totals equal what the approver sees. Counted only = uploaded lines.

## Count app follow-ups (2026-11-28)
- [x] Removed the count email copies (owner decision)
- [x] "I'm done" renamed to "Done Counting" (app + server messages)
- [x] Cashier roles (Sales, Service, Legacy, Regular Cashier Main) can count with the app (rbac.ts + live DB via add-physical-count-permissions.ts)
- [x] Server address fixed to https://pcinet.shop; Server settings removed from the login screen

### Review
- Web build and app type-check pass; APK rebuilt. Deployed to master.

# Mobile Physical Count — Android app + approval page (2026-11-27)

Spec: `docs/superpowers/specs/2026-11-27-mobile-physical-count-design.md` · API: `docs/superpowers/specs/2026-11-27-mobile-count-api.md`

## Todo
- [x] Design agreed (login + branch card, running totals, blind count, offline, count sessions, approval posts counted − system-at-count)
- [x] Schema: CountSession, CountSessionCounter, CountLine, CountLineEdit, CountUnknownItem; `inventory_corrections.count_session_id` + unique (session, item)
- [x] Additive SQL file `prisma/sql/2026-11-27-mobile-count.sql` (db:push would drop 3 backup tables — not used)
- [x] Permissions `physical_count.mobile` / `physical_count.view`, menu item, setup script `prisma/add-physical-count-permissions.ts`
- [x] Phone API `/api/mobile/*`: auth (password + card must match user's branch), products (blind), sessions, join, done, submit, lines, sync (idempotent, clock-corrected, row-locked)
- [x] Web API `/api/count-sessions/*`: list, review, approve (per-item, never twice), send back
- [x] Web pages: Physical Count Sessions list + review (folder tabs, totals over all rows, top scrollbar, Excel/PDF/Print)
- [x] Shared `DataGridTopScrollbar`; pager now offers 25 rows
- [x] Android app `mobile/` (Expo): login + card, start/join, scan (camera / Bluetooth / rugged), confirm pop-up, not-found search, unknown item, edit/delete, offline queue
- [x] Unit tests (qty rules, phone clock correction) — 7 passing; `npm run build` passes
- [ ] OWNER: apply SQL to Supabase, run permission script, build APK, pilot at one branch
- [ ] Later: extend TLA+ model with count-session approval; app icons

## Review
- Phone never changes stock. Only web approval posts, through existing `updateStock()`, as `InventoryCorrection` reason `physical_count` linked to the session.
- Existing Inventory Corrections / Excel import / approve routes unchanged (only a "Physical Count (mobile app)" reason label added).
- Root `tsconfig.json` and ESLint now exclude `mobile/` so the Vercel build is unaffected.
- Telegram: one summary per approved session; no SMS.

---

# Block login outside office hours (2026-11-17) — PLAN, waiting for owner approval

## Findings (live DB, read-only)
- Feature already exists: `ScheduleLoginConfiguration` + `EmployeeSchedule`, checked in `src/lib/auth.ts:504-587`,
  admin page `src/app/dashboard/settings/schedule-login/page.tsx`.
- Live state: `enforce_schedule_login = false`, **0 employee schedules**. Turning it on today would lock out
  every non-exempt user ("not scheduled to work on ...").
- **Timezone bug**: the check uses `now.getDay()` / `setHours()` = server time. Vercel runs UTC, so a
  7:00–18:00 schedule would be enforced as 3:00 PM–2:00 AM Philippine time. Must be fixed before enabling.
- Sessions last 8 hours (`auth.ts:74`), so a 6:55 PM login keeps working until ~3 AM. Login-only block is not enough.
- Pattern (past year): all branches open ~7–8 AM, last logins ~5–6 PM, 7 days a week.
- After-hours report: 530 entries, 18 users (report published as private artifact).

## Owner decision
- No automatic logout at 7 PM (overtime is allowed). Hard limit is **9:00 PM**: login allowed
  6:30 AM – 9:00 PM every day; after 9:00 PM the session ends. Only Super Admin is exempt.
- Done with existing settings: schedule 07:00–20:00 + early grace 30 min (6:30) + late grace 60 min (21:00).

## Plan
- [x] Fix timezone in the schedule check: Philippine time = UTC+8 (no daylight saving), so use
      `Date.now() + 8h` with `getUTC*()`. Small change inside `auth.ts` only.
- [x] End open sessions at the same limit: at login store `sessionEndsAt` (today 9:00 PM PH) in the JWT;
      the `jwt` callback throws once it passes. Verified in next-auth 4.24.11 `core/routes/session.js`:
      a throw clears the cookie and `getServerSession` returns null. Middleware also redirects /dashboard.
- [x] Data (no schema change): insert `employee_schedules` 07:00–20:00, all 7 days, for the 48 active
      non-Super-Admin users (7 all-branch users without a location → Main Warehouse, label only).
      Attendance table is unused (0 rows), so no "late" side effects.
- [x] Type-check (0 new errors; 2 pre-existing at auth.ts:416/458), time-math test, commit + push.
- [x] Turn on `enforce_schedule_login` on live — done 2026-11-17 1:10 PM PH, after production deploy
      0dcbccd9 was READY. 0 active non-exempt users without a schedule.

## Review
- `src/lib/auth.ts`: schedule check now reads PH day/time; allowed window = start − early grace to
  end + late grace (6:30 AM–9:00 PM); `sessionEndsAt` stored in JWT; `jwt` callback ends the session after it.
- `middleware.ts`: /dashboard also treats a token past `sessionEndsAt` as logged out.
- No change for Super Admin / exempt roles, or while `enforce_schedule_login` is off (no limit set).
- Data: 336 rows in `employee_schedules` (48 users × 7 days). Attendance unused, so no side effects.
- Deployed: branch `tier2-security-fixes` 961aa8e1, production `master` 0dcbccd9 (cherry-pick).
- New users must get a schedule on Dashboard → Schedules, or they cannot log in once enforcement is on.
- To undo instantly: set `enforce_schedule_login = false` (Settings → Schedule Login).

---

# Stock pages showing old quantities (2026-11-11)

All Branch Stock / Branch Stock Pivot / Pivot V2 read the `stock_pivot_view` snapshot (materialized view).
Sales, transfers and adjustments never refreshed it, so pages lagged until someone clicked Refresh.

- [x] Add `refreshStockViewIfStale()` in `src/lib/refreshStockView.ts` (refresh only when
      `max(variation_location_details.updated_at)` > `max(stock_pivot_view.last_refreshed)`; never throws)
- [x] Call it in `src/app/api/products/stock/route.ts` (All Branch Stock)
- [x] Call it in `src/app/api/products/branch-stock-pivot/route.ts` (Pivot V1 + V2)
- [x] Type-check touched files (0 errors)

## Review
- Root cause: the snapshot is refreshed only by purchase approval, product edits and the manual Refresh button.
  `updateStock` skips refresh inside transactions (all sales/transfers), and its 2-second timer is unreliable on Vercel.
- Fix: the read APIs check staleness (~3 ms query on 9.9k rows) and refresh only when stock changed.
  Checkout/POS code untouched, so no added time on sales.
- Verified on live DB: check returned `stale = true` for a change at 03:40 after a 03:32 refresh. Timezone is UTC on both sides.

---

# Intermittent-internet hardening (2026-11-10)

Investigation found no duplicate sales/stock moves in production data, but these code gaps could still
produce one on a slow or dropping connection. All fixes are minimal and server-side safe.

## Plan
- [x] `vercel.json`: move functions to `sin1` (same region as the Supabase DB) and give every route a
      time limit longer than its own DB transaction (default 30s → 90s; sales 120s; shift close 300s;
      transfers send/complete/receive, exchange, GRN approve, PI imports 150s). Remove entries that would
      now lower a route below the new default.
- [x] `src/lib/idempotency.ts`: run the handler at most once. If recording the result fails, retry the
      record (not the handler) and return the handler's response. Raise stale-key threshold to 180s
      (must exceed the longest idempotent function lifetime, now 150s).
- [x] `src/lib/client/apiClient.ts`: update the comment that references the old 90s threshold.
- [x] `transfers/[id]/cancel` and `transfers/[id]/complete`: atomic status claim inside the transaction
      (a retry can no longer restore/add stock twice). Return 409 when the claim loses.
- [x] `inventory-corrections/[id]/approve` and `bulk-approve`: atomic status claim inside the transaction.
- [x] POS Cash In / Cash Out: send through `apiPost` (60s timeout, Idempotency-Key, retries) instead of
      bare `fetch` with no timeout. No offline queueing for cash movements.
- [x] Verify build (`next build`; `tsc` has ~2,500 pre-existing errors, none on changed lines), commit, push.
- [x] Set `CRON_SECRET` in Vercel (production/preview/development, sensitive). Active from the next deploy.

## Review
- Root cause of the remaining duplicate risk was a mismatch: Vercel killed API functions at 30s while the
  sales transaction alone was allowed 60s (shift close 600s), and the server sat in Virginia talking to a
  Singapore database (~200ms per query). A sale killed after COMMIT but before the idempotency key was
  marked completed could be replayed as a new sale after the stale-key window.
- Fixes keep the existing architecture: time limits now cover every transaction budget, functions run
  next to the database, the idempotency wrapper can no longer run a handler twice, and the four
  unguarded stock-moving routes got the same atomic "claim the status row first" pattern the
  transfer send/receive jobs already use.
- Invariant to keep in future: `STALE_KEY_THRESHOLD_MS` (180s) must stay greater than the largest
  `maxDuration` of any route wrapped in `withIdempotency` (currently 150s).
- Not changed: the client 60s timeout / retry chain (still tops out ~71s, below the 180s threshold).
- Office follow-ups cleared by the owner: back-to-back SERVICE FEE sales are real; HIKSEMI "Enable
  Stock" toggling is deliberate (free items).

---

# Audit: Main Dashboard values vs online database (2026-11-09, "This Year")

Read-only SQL against Supabase (business 1). API: `src/app/api/dashboard/stats-cached/route.ts`. No code changed yet.

| Card | Dashboard | Database | Verdict |
|---|---|---|---|
| Net Sales (Σ total_amount, completed+pending) | 163,418,014.90 | 163,418,014.90 | ✅ |
| Gross Sales (Σ subtotal) | 165,737,197.25 | 165,737,197.25 (= line items exactly) | ✅ (see note 5) |
| A/R Outstanding | 12,925,082.52 | 12,925,082.52 this year / **13,344,814.60 all-time** | ⚠️ hides ₱419,732 from older sales |
| Purchases (Period) | 119,475,590.69 | 119,475,590.69 (271 received POs) | ✅ |
| A/P Outstanding | 144,951,092.66 | 144,951,092.66 (339 of 351 AP rows unpaid) | ✅ math / ⚠️ no supplier payments recorded |
| Total Sell Return | 470,530.00 | 469,240 exchanged + **1,290 voided** | ❌ counts a voided return |
| Total Supplier Return | 1,370,280.55 | 1,312,280.55 approved + **58,000 pending** | ❌ counts pending returns |
| Expense | 0.00 | only 2 *draft* expenses (₱3,000) | ✅ |
| Low Stock "10 product(s)" | 10 | **56 active products** (276 location rows) | ❌ list capped at 10 |
| Payments to Suppliers "Sum" | 1,135,215.55 | 1,312,280.55 (11 payments) | ❌ sum of first 10 rows only |
| Pending Transfers | 1 | 1 (in_transit) | ✅ |
| Sales by Location (Today) | Main 1.156M / Bambang 129.9K / Tugue 61.9K | same | ✅ |

## Notes
1. Timezone: sale_date is stored as a date (00:00 UTC), so Manila day/year boundaries line up. No gap.
2. sales.paid_amount = Σ sale_payments for all 19,561 sales. A/P balance = total − paid for all rows.
3. A/P Outstanding has no date filter (includes 80 POs from 2025, ₱26.8M) — that's why it is bigger than this year's purchases. Correct by design.
4. Only supplier-return credits exist as supplier payments. If the office pays suppliers outside the system, ₱145M is overstated in real life (process issue, not code).
5. 421 sales have total_amount higher than (items − discount), Σ ₱396,141 (e.g. InvBambang01_10_2026_0004: items 31,729, charged/paid 39,999). Customers paid the higher total, so Net Sales is right, but Gross is ₱396K lower than real and Gross−Net ≠ discounts. Needs office confirmation of what these are.
6. Low-stock query also includes deleted/inactive products (70 of 346 rows).

## Fixes
- [x] Sell Return: exclude voided/rejected → 469,240
- [x] Supplier Return: approved/completed only → 1,312,280.55
- [x] Low Stock: real distinct-product count, skip deleted/inactive → 56
- [x] Payments to Suppliers: footer shows server total of the whole period (`/api/payments` now returns `totalAmount`) → 1,312,280.55
- [x] A/R Outstanding: no date filter, owner confirmed (matches A/P) → 13,344,814.60
- [x] Type-check: same 41 old errors in touched files before and after, none new
- [ ] Ask office about note 4 and note 5

## Review
- Files: `src/app/api/dashboard/stats-cached/route.ts`, `src/app/api/payments/route.ts` (additive `totalAmount` field), `src/app/dashboard/page.tsx`.
- Every new value checked with the same filters against the online DB (verified above).
- A/R card no longer changes with the Period dropdown; it is a balance, like A/P.
- Dashboard cache is 60s, so new values appear within a minute after deploy.

---

# Fix: Shift cannot be closed after an interrupted close (Tuguegarao SHIFT-20261104-0001)

Plan: C:\Users\Warenski\.claude\plans\i-am-trying-to-warm-backus.md

## Todo
- [x] Close route: clear the leftover Z reading + closing cash count on a still-open shift instead of blocking it (`src/app/api/shifts/[id]/close/route.ts`)
- [x] Close page: show the error inside the authorization box, next to the Confirm button (`src/app/dashboard/shifts/close/page.tsx`)
- [x] Type-check: no new errors (only errors that already existed)
- [x] After deploy: shift 1015 closed (Nov 5, 8:44 AM), balanced ₱28,974, single Z #332, location 4 zCounter = 332

## Review
- Root cause: on Nov 4 the close of shift 1015 saved its cash count (id 1021) and Z reading #332 (id 8568), but the final transaction (zCounter++ and status=closed) never finished. Every retry was then rejected with "already has a Z Reading", and that error showed at the top of the page, out of view.
- Fix: an open shift that has a Z reading can only come from an interrupted close, because only the close route writes Z readings. The route now deletes those leftovers and retries. zCounter was never incremented, so the Z number stays #332.
- No manual database changes, per the user's decision.
- Known issue, not changed: page.tsx:495 refers to `updatedZReading` outside the block where it is defined, so the localStorage recovery cache is never saved.

---

# Exchange: configurable window + manager override + auto cash refund

Plan: C:\Users\Warenski\.claude\plans\please-see-how-you-smooth-graham.md

## Todo
- [x] A. Schema: `Business.exchangeWindowDays Int @default(30)`; prisma generate
- [x] A. `/api/business/settings` PUT accepts + validates `exchangeWindowDays`
- [x] A. POS Settings page: numeric field
- [x] B. Exchange route: window from settings; past window → manager password; record authorizer
- [x] B. Exchange route: exchange-down → `CashInOut type=refund` on current open shift; 400 if no open shift
- [x] F. Exchange route: set `CustomerReturn.replacementSaleId`
- [x] G. Exchange route: unitCost on exchange sale items + stock ledger
- [x] C. Void route: delete refund row when voiding exchange (open shift)
- [x] D. ExchangeDialog: fetch window, warning + manager password, refund notice, send managerPassword
- [x] D. ExchangeInvoicePrint label
- [x] E. Cash in/out report pages: "Refund" label/badge/filter
- [x] Build passes (`npm run build`)
- [x] Review section

## Review

### What changed
- **Setting** `Business.exchangeWindowDays` (Int, default 30). Editable on Settings → POS Settings. Validated 0–365 in `/api/business/settings`.
- **Exchange route** (`/api/sales/[id]/exchange`):
  - Window read from business setting instead of hardcoded 7.
  - Past window → requires `managerPassword` (same role list + bcrypt check as refund/void). Authorizer stored in `CustomerReturn.approvedBy/approvedAt` and appended to notes + audit log.
  - Exchange-down on a paid sale → `cash_in_out` row `type='refund'` on the cashier's current open shift, `referenceNumber` = exchange number. Every expected-cash formula already subtracts non-`cash_in` rows, so X/Z reading and shift close drop automatically. Expense reports filter `type='cash_out'` so refunds are not expenses.
  - No open shift + refund due → 400 before any write.
  - Bug fix: `CustomerReturn.replacementSaleId` now set → original sale ← return → exchange sale linked by FK; "previous exchanges" warning now shows replacement invoice.
  - Bug fix: exchange sale items and stock ledger now carry `unitCost` (was 0) → profit report COGS correct.
  - Response includes `cashRefundAmount`.
- **Void route**: voiding an exchange on an open shift deletes its refund row (cash comes back).
- **ExchangeDialog**: loads window on open; past-window sale loads with amber warning + manager password field (also reacts to server `requiresManagerAuth`); green notice shows cash refund amount; sends `managerPassword`.
- **Receipt**: "Cash Refunded to Customer" vs "Credit to Customer" (credit sale).
- **Reports**: Cash In/Out + Non-Sales Cash pages show REFUND badge and filter option.

### Untouched on purpose
- `incrementShiftTotalsForExchange` / running totals, all reading formulas.
- Credit-sale exchange path (AR adjustment) unchanged.
- `sales/[id]/refund/route.ts` (pre-existing broken writes, no UI uses it).

### Deploy steps
1. `npx prisma generate` (done locally) and `npm run db:push` against production DB — adds one nullable-default column, no data change.
2. Deploy. Default window becomes 30 days (was 7).

### Verification done
- `npx prisma generate` OK.
- `npm run build` exit 0 (warnings are pre-existing unrelated imports).
- `tsc --noEmit`: no new errors in touched files (project has ~2.5k pre-existing errors; build ignores TS errors).

### Manual test checklist (production-like data)
See plan file verification list: within window, past window (wrong + right password), exchange-down with/without open shift, exchange-up, equal value, credit sale, void exchange, X/Z expected cash, profit report COGS, cash-in-out report badge.

### Follow-up (2026-10-09)
- [x] Fixed `api/sales/[id]/previous-exchanges` (always 500: selected non-existent `product`/`productVariation` relations on CustomerReturnItem). Now selects `productId`, looks up names, scoped by businessId. Verified read-only against production data; build passes; deployed (master 72b6d13).
- E2E on throwaway DB: 41/42 passed before this fix; the one failure was this endpoint.
- Incident: seed accidentally ran against production, added 2,117 role_permissions rows; all deleted (backup CSV kept). Never run `db:seed`/`db:push` with the main `.env`.

### Follow-up 2 (2026-10-10) - deep exchange test on isolated local Postgres
- [x] Fixed: item could be exchanged again after the 5-min duplicate window (double refund / phantom stock). Happened once in prod: InvBambang12_20_2025_0010 (RTN-EXC-202512-0014/0015). Data left as is.
- [x] Fixed: line discount treated as per-unit in exchange credit (qty>1 discounted lines credited wrong). API + dialog.
- [x] Tests: 49/49 new (multi-item, partial qty, GCash, discounts, cashier role, window edges, double-submit, void re-exchange, ledger reconciliation) + 42/42 original. Deployed master e143cb5.
- Not tested: Exchange dialog in a real browser (automation failed to load pages). Serial numbers (not used in prod).

### Follow-up 3 (2026-10-10) - Exchange Receipt froze POS (Bambang, EXC-202610-0003)
- Cause (reproduced in Edge): Exchange Receipt "Print" opened a separate 800x600 popup window and called print() there. While that print dialog is open the POS tab's JavaScript is fully blocked (same-origin popup shares the event loop). If the popup goes behind the main window, the cashier sees a frozen POS with the receipt still showing, busy cursor, nothing clickable.
- [x] `ExchangeInvoicePrint.tsx`: print from a hidden iframe on the same page instead of a popup. Print preview now opens over the POS tab itself (cannot get lost behind windows); iframe removed after printing. Same HTML/CSS, same printed layout (compared print previews old vs new on EPSON TM-T82X).
- [x] `pos/page.tsx`: missing `import { toast } from 'sonner'` (Package load threw ReferenceError after adding items).
- Ruled out (tested, not a cause): dialog hand-off between Exchange dialog and Receipt. Closing the receipt worked 30+/30+ rounds on old code incl. 6x CPU throttle and production-size catalog (2,100 products, 5 locations).
- Production data checked read-only: EXC-202610-0003 saved once, one refund row of 2,819 on shift 944. No cleanup needed.
- Note: `SalesInvoicePrint.tsx` uses the same popup print pattern (same freeze risk on sales receipts). Not changed here.

### Follow-up 4 (2026-10-10) - Sales receipt print + Sales list Re-Print
- [x] `SalesInvoicePrint.tsx`: same freeze risk as exchange receipt (popup + print()). Now prints from hidden in-page iframe; preview opens over the current tab. Kept the `/print/sales-invoice/<invoice>` print URL (set on the iframe; page URL unchanged).
- [x] `dashboard/sales/page.tsx` Re-Print: was always failing. `/api/sales/[id]/reprint` includes `SaleItem.productVariation` (relation does not exist) and returns a different shape than the receipt reads. Re-Print now loads `/api/sales/[id]` (same data + same view/view_own checks as the working sale detail print). `/reprint` API left as is (no callers now).
- Tests (Playwright, Edge, isolated local Postgres): POS real sale -> receipt, Sales list Re-Print, Sale detail; each in 80mm/A4/Letter/Legal. New code 53/53: no popup, iframe cleaned up, page URL unchanged, page clickable after Close, no page errors. Old code 20/21 (Re-Print failed = bug above).
- Printed HTML old vs new: byte-identical for all paper sizes (POS + detail). Re-Print output identical to detail page except the red REPRINT badge. Headed check: preview opens in-tab on EPSON TM-T82X 80mm.
- Not changed, noticed in prod logs: `api/supplier-returns` POST includes `location` on SupplierReturn (no such relation) -> 500 after the return is created.

### Follow-up 5 (2026-10-10) - Supplier return "Failed" after saving
- Cause: `POST /api/supplier-returns`, after the transaction and audit log, re-reads the return with `include: { location }`. SupplierReturn has no `location` relation -> Prisma error -> 500 "Failed to create supplier return" although the return WAS saved. Cashier stays on the form and may resubmit (5-min duplicate guard blocks only within 5 minutes). Every create since Aug 7 hit this (prod errors on returns #10, #11).
- [x] Removed the invalid include; location name fetched separately (same pattern as `api/supplier-returns/[id]`), scoped by businessId. Response now includes `location` like the detail endpoint.
- Tests (isolated local Postgres): API old 4/8 (500 but saved) -> new 10/10 (201, one row, returnNumber, location, product name, identical resubmit 409, bad qty 400, list + detail 200). UI create-manual page in Edge: old = error toast + stays on form + row saved; new 6/6 = success toast, redirect to list, one row, correct values.
- Production (read-only): SR-202601-0001 and SR-202601-0002 look like a duplicate (same supplier 40, variation 139 x100, 22,000, 21s apart, both pending). Not changed.
- Not changed: `supplier-returns/new` (serial-lookup flow) sends productVariationId = productId and a serial string as serialNumberIds; unused (no serial records in prod). Dashboard mounts two sonner Toasters (providers.tsx + dashboard/layout.tsx) so every toast shows twice.

### Follow-up 6 (2026-10-12) - Serial No. on exchange (trace replacement units) + Exchange Items report
- [x] `ExchangeDialog.tsx`: optional "Serial No." box per returned item (pre-filled from the original sale's serials) and per replacement item. Comma/newline separated.
- [x] `api/sales/[id]/exchange`: saves typed serials as `[{serialNumber}]` (same shape as POS sale) on CustomerReturnItem and the replacement SaleItem; receipt data includes them (existing "SN:" line on the Exchange Receipt now shows). Bad input ignored (non-array/non-string dropped, max 191 chars, max 100). No schema change; stock/cash logic untouched.
- [x] Exchange Items report API: was ALWAYS 500 (includes `location` on CustomerReturn, `product`/`productVariation` on CustomerReturnItem, `productVariation` on SaleItem - none exist). Names now looked up separately. Added returned/replacement serial fields.
- [x] Exchange Items report page: "Serial No." column under Returned and Replacement (searchable, exported). Fixed date filters: handlers spread stale `filters` so DevExtreme's programmatic valueChanged wiped Start Date -> error toast on load and Generate failed; "This Month" used UTC (started Sep 30). Now functional state updates + local date.
- Tests (isolated local Postgres + Edge): exchange regression 49/49; serial API/report 22/22 (old report route 500 reproduced, new 200); UI 13/13 (prefill, receipt SN lines, DB rows, report columns, search by serial, old saved grid layout still shows new columns); report filters 8/8 (old code: error toast + missing startDate reproduced). `npm run build` ok.

### Follow-up 7 (2026-10-16) - Back-encode missed exchange InvMain09_30_2026_0008 (JONELIX GACAD)
Cashier swapped HP OMNIBOOK 5 16-BC1015AU (SN CND5360V3J, 64,990) for HP OMNIBOOK 5 16-AF1062TU (SN CND528007B, 63,990, paper SI 91688) and gave 1,000 cash back, but recorded only a Cash Out (cash_in_out 2519, shift 960). Likely cause: staff still followed the old hard 7-day block (removed 2026-10-09; window is now 30 days, sale was 16 days old).
- [x] One-off script `scripts/exchange-InvMain09_30_2026_0008.ts` mirroring `api/sales/[id]/exchange` (dry-run default, `--commit` writes)
- [x] Dry-run reviewed with user
- [x] Shift 960 was closed (balanced, 86,072) before commit -> per user: closed shift untouched. No refund row, Cash Out 2519 kept, shift totals not changed, EXC sale shiftId null (X/Z re-query sales by shift_id).
- [x] Committed run: RTN-EXC-202610-0007 (return id 96) + EXC-202610-0007 (sale id 18518, total 0), +1 var 1846 / -1 var 1862 at Main Store, audit log.

#### Review
- Verified (read-only): Main Store qty var 1846 = 1, var 1862 = 0; ledger rows customer_return +1 / sale -1; return linked to EXC sale; shift 960 still closed, ending/system cash 86,072, 0 over/short, running totals unchanged; row 2519 unchanged.
- Trade-off: 1,000 stays a Cash Out (shows in Cash In/Out report, not tied to EXC number). Voiding EXC-202610-0007 later will not touch that cash row.

### Follow-up 8 (2026-10-16) - Exchange: calmer UI, location-code override, cash-count gaps
Cashier skipped an exchange fearing the old 7-day block. Prod check: all 4 exchanges since Oct 9 (2 refunds, 2 pay-more) closed 0 over/short.
- [x] Route: past-window override accepts manager password OR location code (same check as Void)
- [x] Route: charge (pending) sale -> payment forced 0 (was "Payment amount mismatch" error when customer pays more)
- [x] Route: customer pays more with no open shift at location -> blocked (was posting cash to original sale's old shift = OVER)
- [x] Dialog: no yellow past-window toast; calm blue note with password / location code choice
- [x] Dialog: charge sale texts (added to / deducted from balance, no cash); refund box "do not add a separate Cash Out"
- [x] Route: exchange location = cashier's open shift location (session never had currentLocationId -> always used original sale's branch; cross-branch refund/pay-more found no shift). Prod: no user has 2 open shifts, 0 cross-branch exchanges so far.
- [x] tsc clean for both files; `npm run build` ok
- [x] Local DB scenario tests (throwaway local DB, real API + NextAuth login): 16/16 PASS

#### Review
- Paid sale: refund -> refund row on cashier shift; pay-more cash -> payment on shift (+runningCashSales); gcash -> runningGcashSales only. Shift close with independently computed cash: over 0 / short 0 (2 shifts, incl. cross-branch + charge + past-window cases).
- Charge sale: pay-more now 200 (was 400 mismatch), balance +diff, no cash; exchange-down balance -diff, no refund row.
- Past 30 days: no auth -> asks; wrong location code 403; valid location code 200 (approver = cashier, code in notes); manager password 200.
- No open shift: pay-more and refund both blocked, nothing written.
- Cross-branch (sale at A, cashier shift at B): cash + stock land on B shift/location, A untouched.
- Not changed: serial-number movement rows still use the original sale location (only when serial IDs are sent; unused in prod). Location code check same as Void (any active code of the business, case-sensitive). Seed lacks stock DB functions (update_inventory_with_history etc.) - test DB needed database/functions/*.sql.

---

# Batch Price Increase — TP-Link / Mercusys (2026-10-17)

- [x] Read `batch price increase.xlsx` (62 rows, `Item Name` / `New SRP`)
- [x] Read-only preview vs Supabase: 62/62 exact name matches, 0 missing, 0 duplicates
- [x] Script `scripts/update-prices-batch-increase-oct2026.ts` (copy of update-prices-from-excel.ts, match by name, per-product transaction)
- [x] Ran on online Supabase: 62 updated across 4 active locations
- [x] Verified: all variation + location prices = new SRP (62/62)

## Review
Updated `productVariation.sellingPrice` and `variationLocationDetails.sellingPrice` for 62 networking items. 2 rows were already at target (MA12N 319, TAPO C501GW 4490). Largest jumps: OC200 4490→9090, ER605 2390→5190, LS105G 800→1790. No app code changed.

---

# Price Adjustment — Laptops (2026-10-28)

- [x] Read `PriceAdjustment.xlsx` (49 rows, no header: col A = product name, col B = new SRP)
- [x] Read-only preview vs Supabase: 49/49 exact name matches (R9UE row needs whitespace normalize), 0 duplicates
- [x] Script `scripts/update-prices-adjustment-oct28-2026.ts` (copy of oct2026 batch script; header-less sheet + collapse spaces)
- [x] Ran on online Supabase: 49 updated across 4 active locations
- [x] Verified: all variation + location prices = new SRP (49/49)

## Review
Updated `productVariation.sellingPrice` and `variationLocationDetails.sellingPrice` for 49 laptops (Acer, HP, Asus, Gigabyte, MSI, Dell). 1 row already at target (MSI PRESTIGE 79995). Decreases: ACER AN16S 124999→105999, HP AG0034AU, HP VICTUS S1557AX, ASUS UX5304MA, MSI CYBORG. Largest increase: DELL 15 5250 59990→89990 (confirmed by user). No app code changed.

---

## Data fix 2026-10-29 — InvBambang10_29_2026_0010 missed canvass discount (online Supabase)

ASUS V3607VM-RP045W line: cashier forgot line discount 3,000 "PRICE DURING CANVASS"
(canvass 81,995; SRP rose to 84,995). Customer LGU BAMBANG MEO, charge invoice, unpaid.

- [x] Snapshot before (rollback values)
  - sales 19257: subtotal 270815, discount_amount 0, total_amount 270815, paid 0
  - sale_items 33471: unit_price 84995, discount_type/value null, discount_amount 0, remark null
  - sale_payments 19971 (credit AR placeholder): 270815
  - cashier_shifts 1001 (open): running_net_sales 285974, running_total_discounts 0, running_other_discount 0
  - sales_personnel 3: total_revenue 23182917.55 (live, changes with sales)
- [x] Apply line discount 3000 + remark, sale discount 3000 / total 267815, credit row 267815
- [x] Shift 1001: net −3000, total & other discount +3000; sales personnel 3 revenue −3000
- [x] Audit log row
- [x] Verify

### Review
Applied as one guarded DO-block transaction on Supabase (every UPDATE required exactly 1 row
matching the old values, else full rollback). First attempt failed on table name `businesses`
(actual `business`) and rolled back cleanly — verified no partial write — then re-run succeeded.
Result: ASUS line 84,995 − 3,000 = 81,995 (fixed, "PRICE DURING CANVASS"); sale subtotal 270,815,
discount 3,000, total/AR 267,815 = sum of item nets; credit row 267,815; shift 1001 net −3,000,
total/other discount +3,000 (gross/VAT unchanged, same as POS); sales personnel 3 −3,000;
audit_logs 41449. No code change.

---

# Price Adjustment — Vention + Tecno (2026-10-30)

- [x] Read `PRICEADJUSTMENTVENTION.xlsx` (6 rows) + `PRICEADJUSTMENTTECNO.xlsx` (11 rows); no header, col A = name, col B = new SRP
- [x] Read-only preview vs Supabase: 17/17 exact name matches, 0 duplicates
- [x] Script `scripts/update-prices-adjustment-oct30-2026.ts` (copy of oct28 script; loops both files)
- [x] Run on online Supabase (variation + all active location prices)
- [x] Verify all 17 prices = new SRP

## Review
Updated `productVariation.sellingPrice` and `variationLocationDetails.sellingPrice` for 17 items (6 Vention, 11 Tecno) across 4 active locations. Verified 17/17 (68 location rows). 1 row already at target (SPARK GO3 4/64 TITANIUM GREY 6499). All increases; largest: VENTION ALIBL HDMI 10M 450→799, ALIBN 15M 790→1239, VAS-A16-B300 140→219 (confirmed by user). No app code changed.

---

## Inventory Corrections grid: record count + First/Prev/Next/Last paging (2026-11-23)

- [x] Root cause: `<Scrolling mode="virtual">` made the grid one long scroll list, so paging did not work like real pages -> removed
- [x] New shared `src/components/DataGridPagerBar.tsx` (hook `useDataGridPager` + bar) for any DevExtreme grid
- [x] Rows per page 10/20/30/40/50/100 (default 20), "Showing X–Y of Z records", First / Previous / Page N of M / Next / Last (disabled at ends)
- [x] Built-in DevExtreme pager hidden (`<Pager visible={false} />`) so there is only one pager
- [x] Build passes (`npm run build`, exit 0); no new type errors

### Review
- Only `inventory-corrections/page.tsx` (4 small edits) + new pager component. No API/database changes.
- Record count = rows after filters/search. The page loads up to 1000 newest corrections (`?limit=1000`, unchanged).

---

# Formal verification: no double stock posting (2026-11-23)

- [x] Map every route that moves stock and how it blocks a second posting
- [x] TLA+ models in `formal/` (Checkout, TransferStock, SaleReturns, Receiving) + `bash formal/run.sh`
- [x] Show each passing model fails when its guard is removed
- [x] Project skill `.claude/skills/verify-stock-posting/SKILL.md` (coverage table, sync commit fb30d53b)
- [x] Hand-off test: scratch break in job-processor.ts caught, then reverted

## Review
- No product code changed. Added only model files, a run script, a skill, and a .gitignore line.
- Proven safe: checkout with the same key; transfer send-async / receive / complete-async (the routes the screens use); approving a GRN, supplier return, purchase return or replacement twice.
- Findings (NOT fixed, waiting for owner's decision), details in the skill: F1 transfer cancel after receive, F2 plain status updates reopen transfers, F3 void vs exchange race, F4 customer return on a voided sale / repeat returns, F5 two GRNs at once, F6 checkout killed after commit (rare). Refund route: no guard, but broken and unused.

---

# Fix double stock posting findings F1-F6 (2026-11-23) - approved by owner ("fix all")

- [x] F1 transfers/cancel: cannot cancel a received transfer; restore decision read inside the transaction
- [x] F2 mark-arrived / start-verification / verify-all / verify-item: status update only if status unchanged; receive + complete set stockReceived so destination stock is added once
- [x] F3 void (both routes) + exchange: lock the sale row and re-check status/returns inside the transaction
- [x] F4 customer returns: refuse voided sales, count earlier returns (create + approve, approve re-checks under sale lock)
- [x] F5 GRN: create locks the purchase row and re-checks pending GRN + quantity; approve re-checks ordered quantity
- [x] F6 checkout: stale 'processing' key on /api/sales is not re-run automatically
- [x] Update TLA+ models to the fixed code, all configs pass, skill sync commit moved
- [x] Type-check touched files, commit, push

## Review (fixes)
- Code commit 80193d81 (16 route/lib files, small guarded checks only; no schema or UI change).
- Proof: all 9 TLA+ configs pass on the fixed code; removing each new guard from the model makes it fail (9/9).
- Type-check: per-file error counts identical before/after for every touched file (project has ~2800 pre-existing errors; builds ignore them).
- Live DB read-only checks: 0 over-received PO lines (GRN check blocks no normal work), 0 open transfers with stockReceived set, live stock function is the safe server-side version.
- Owner to check by hand: exchanges RTN-EXC-202606-0003 (InvBambang06_07_2026_0002) and RTN-EXC-202606-0002 (InvMain06_05_2026_0009) are on voided sales - stock may be +1 too high for those items.
- Still open: sales/[id]/refund route (broken + unused) has no already-refunded check.

---

# Formal verification, part 2: the areas not covered yet (2026-11-24) - approved by owner (re-ran /create-formal-verification-skill)

Same method as part 1: a TLA+ model per area, each request = (pre-check outside the transaction) + (transaction as one step),
TLC tries every order of 3-4 overlapping requests. A model that fails on today's code = a suspected bug, confirmed only after
replaying the trace against the route line by line. No product code is changed in this part.

## Models to write (formal/)
- [x] Corrections.tla - create / approve / bulk-approve / reject / edit / delete overlapping.
      Proves: stock posted once per correction; a rejected or deleted correction never posts; an approved one is never flipped to rejected.
      Suspected: reject/delete use plain updates (no status in WHERE); approve claim only excludes 'approved'.
- [x] Imports.tla - physical-inventory import, import-safe, admin upload, opening stock, product import, with retries and a sale in between.
      Proves: uploading the same count twice does not move stock twice; final stock = counted qty; opening stock set once.
      Suspected: import / admin upload post a stale CSV difference again on every re-upload; opening-stock checks are outside the transaction.
- [~] Serials.tla (NOT built: 0 serial numbers in production; risks written in the skill instead) - sale, transfer send/receive, supplier return, void, exchange on the same serial.
      Proves: a serial is sold at most once and is in one place; serial status agrees with stock.
      Suspected: sale updates the serial by id only, so two sales can sell one serial.
- [x] StockFunction.tla - the database function update_inventory_with_history (v3) and the bulk one.
      Proves: balance = sum of movements; never negative unless allowed.
      Suspected: when no stock row exists yet, two first postings at once can lose one.
- [x] Payments.tla - AR (customer pays a credit sale) and AP (single + batch supplier payments, AP edit).
      Proves: paid = sum of payment rows; paid never > amount due; status 'paid'/'completed' exactly when balance = 0; voided sale cannot be paid.
      Suspected: two payments at once overpay (AR) or lose one (AP writes absolute amounts from a stale read).
- [x] Shifts.tla - open, close, force-close, and sale / AR payment / cash in-out / void / refund landing at the same time.
      Proves: one open shift per user; a shift closes once (Z counter +1 once); nothing is added to a closed shift; system cash = the money recorded in it.
      Suspected: two closes both count; late sale/payment lands in a closed shift; two open shifts per user.
- [x] Bigger numbers: add a larger config to each part-1 model where TLC still finishes in a few minutes.

## Then
- [x] For each failing model: replay the trace against the code, list confirmed findings (G1, G2, ...) in plain words, with real-data checks (read-only SQL) of whether it has already happened in production.
- [x] Show each passing model fails when its guard is removed.
- [x] Add the configs to formal/run.sh (known bugs marked expected=fail); extend skill verify-stock-posting (stock parts) and add skill verify-money (AR/AP/shifts).
- [x] Commit + push (models, run.sh, skills only).
- [ ] Owner decides which findings to fix (separate step, like part 1).

## Review (part 2)
- New TLA+ models in `formal/`: Corrections, Imports, StockFunction, Payments, Shifts, each with today's-code configs and a `Fixed` config.
  Bigger configs for the part-1 models: Checkout_Large, TransferStock_Large, SaleReturns_Large, Receiving_Large (`bash formal/run.sh large`, about 2.5 min, all pass).
  Receiving with 5 requests also passed once (367M states, ~1h40m), which is too slow to keep in run.sh.
- `formal/run.sh`: prefix filter (`run.sh Payments`), new configs with expected results, and a `large` mode.
- Skills: `verify-stock-posting` extended (corrections, imports, opening stock, DB function, bounds); new `verify-money` (AR/AP, shifts, Z readings).
- Findings (confirmed against the code, NOT fixed; the owner decides):
  - G1: a rejected correction can be approved; reject/edit/delete race with approve.
  - G2: two approvals for one item at once give a wrong stock.
  - G3: a double-submitted admin count upload adds the difference twice.
  - G4: opening stock saved twice or during a sale gives a double ledger row or an overwrite.
  - G5: the DB function's very first posting per item+branch, two at once, loses one.
  - G6: AR: payment on a voided sale un-voids it; concurrent payments overpay or leave the sale pending.
  - G7: AP: concurrent supplier payments lose one from paidAmount.
  - G8: shifts: a double close counts Z and accumulated sales twice (HAPPENED: Main Store z_counter 358 vs 355 closed shifts, accumulated sales +PHP 1,053,842 from 3 shifts closed twice); a late sale is missed by Z; two open shifts are possible.
- Proven able to fail: every Fixed config fails with Fixed=FALSE. The guards were removed in StockFunction and Imports, and they failed.
  Hand-off test: a scratch break in `src/app/api/payments/route.ts` was caught by verify-money, then reverted.
- Serials not modelled (0 serial rows in production). No product code changed. Production SQL was read-only.
- Follow-up check (2026-11-24, read-only): G8 has not happened since 27 Jan 2026 (0 double Z readings in 1,072 shifts, Feb-Nov). In Jan-Nov 2026, Z equals running totals. No overlapping open shifts since June. Only Main Store's old +3 Z counter and +PHP 1,053,842 remain to correct (with the accountant). The code race is still open.

---

# Physical Count: multi-day recount double-add, stuck sessions, explain differences (2026-12-03)

## What I found (read-only check of production data)
- Rule today: item total = SUM of all its lines in the session (meant for one item in several spots).
  The phone shows "Already counted X / Total now X+Y", but it still adds.
- F1 (the owner's worry) Recount on a later day ADDS to the earlier count. Worse: lines from an earlier day are locked
  (no edit/delete), so a counter who sees yesterday's count was wrong can only ADD another line, which doubles it.
  HAPPENED: session #1 Tuguegarao, 2 items (GAMDIAS M1-1203 BLACK ARGB and WHITE ARGB), 1 on Nov 29 + 1 on Nov 30 = 2 (system 2).
  Can't tell from data if that is 2 real units or the same unit counted twice -> ask the branch.
- F2 Multi-day counts mix days: total = lines from different days, system qty = snapshot of the LAST line only.
  If the item sold between the two days, the difference is wrong.
- F3 Sessions never end. #1 open since Nov 28 (6 days). #2 counted over 5 days (Nov 28 - Dec 2).
  No expiry, no reminder, no admin Cancel / Close.
- F4 One counter blocks everyone: Submit needs EVERY counter to tap "Done Counting". In #1, Sampol Sampul joined,
  counted 1 line on Nov 28, never tapped Done -> nobody can submit #1. No web way to fix. The branch also
  can't start a new count while #1 is active (one active count per branch).
- F5 Web review: the summary cards are not clickable, and "moved" / a difference has no explanation of where it came from.
- F6 (found while building the Why panel) An EDITED count keeps the system qty of its FIRST count time.
  HAPPENED: session #2 ASUS E1504TA: counted 8 at 11:29 (system 8), edited 8 -> 7 at 15:39 because a unit left,
  transfer out -1 posted at 15:40. Review shows -1 (-P26,346) but real stock is right (7). Approving would make it 6.
  -> Do NOT approve that item. Fix idea (owner OK needed): an edit re-takes the system qty at the edit time.
- Session #2: no item counted twice; only difference is the false -1 above. #3 Bambang: same-day, fine.

## Plan (each step small; server first, phone wording later)
- [ ] 1. Recount REPLACES an earlier-day count (server, sync route): when a new line for an item arrives and the
         same item has lines from an EARLIER Philippine day in this session, those older lines are marked deleted
         (kept in Edit history as "replaced by recount on <day>"). Same-day lines still add up (several spots).
         Phone already mirrors the server after each sync, so totals fix themselves.  [needs owner OK: Option A]
- [ ] 2. Web: admin actions on an open/sent-back count: "Mark all done & submit for review" and "Cancel count"
         (needs physical count approve permission, reason required, audit log). Frees the branch.
- [ ] 3. List page: red "Open N days" badge when a count is open more than 1 day.
- [x] 4. Review page: summary cards clickable (Items with a difference -> filter grid to those rows).
- [x] 5. Review page: click a row -> side panel "Why": every line (who, when, spot, qty), system at count,
         edits, and for "moved": the stock movements after the count (date, type, qty, reference), in plain words.
- [ ] 5b. Edited count re-takes the system qty at edit time (F6).  [needs owner OK]
- [ ] 6. Phone app (next APK build): confirm pop-up says "Counted on Nov 29: 1. This new count REPLACES it"
         instead of "Total now". Rules screen text.
- [ ] 7. Type-check + build, test on a copy, commit + push.

## Rules for counters (to send)
- Finish a branch count the same day if you can. Submit at the end of the day.
- Several spots of one item: count all spots on the SAME day (they add up).
- Wrong count today: edit or delete it today (tap the item -> edit).
- Recount on another day: just count again; the new count replaces the old one (after step 1).
- Everyone who joined must tap "Done Counting"; then one person taps Submit.

## Owner decision (2026-12-03): "go" — one count per branch per day
- [x] Count closes itself when its Philippine day ends (closePastDayCounts in src/lib/mobileCount.ts, run at the
      start of every phone + web count request; no cron). With counts -> Waiting for approval (submittedBy NULL = auto);
      nothing counted -> Cancelled. The branch is freed for today's count.
- [x] Phone "current" / Start / Join use today's count only (activeLocationId). Joining an earlier day's count -> 409.
- [x] Late upload: counts made on that day but sent the next morning still go into that day's count.
- [x] Newest count wins: an item counted again in a LATER count of the same branch is "Replaced by #N" in the review
      and is never posted from the older count (also at approval), so nothing is adjusted twice.
- [x] Fix B: a changed count takes the system qty at the time of the change (sync route).
- [x] Web: earlier day's count can't be sent back; "Close without changes" (approve with nothing selected) instead.
      "Cancelled" status badge; "(closed automatically at the end of its day)" note.
- [x] Rule Summary: docs/PHYSICAL_COUNT_RULES.md
- [x] Proof: tsc clean (only the old file-saver-es typing note), unit tests 11/11, npm run build EXIT 0.
      Read-only SQL: on first run #1 Tuguegarao -> Waiting for approval; #2, #3 unchanged (branches freed).
- Not changed: phone app (works as is: on a new day it shows "Start new count"). Phone wording can follow later.

## Auto-start today's count (Dec 3)
- [x] GET /mobile/count/sessions/current: no count today → create it and join the caller (`ensureTodayCount`); open → auto-join. Race-safe via unique active_location_id (P2002 → re-read). Submitted counts are not reopened silently.
- [x] Submit: only counters who actually counted must tap "Done" (auto-joined viewers don't block).
- [x] Web list hides "cancelled" (app opened, nothing counted) unless that status is asked for.
- Server-only: works on v1.0.0 and v1.1.0 phones, no APK.
