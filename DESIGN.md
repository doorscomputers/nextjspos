---
name: PCINET
description: Point of sale and multi-branch inventory for a computer retail business, built for fast keyboard work at the counter.
colors:
  counter-blue: "oklch(54.6% 0.245 262.881)"
  counter-blue-deep: "oklch(48.8% 0.243 264.376)"
  counter-blue-wash: "oklch(97% 0.014 254.604)"
  counter-blue-line: "oklch(88.2% 0.059 254.128)"
  go-green: "oklch(62.7% 0.194 149.214)"
  go-green-deep: "oklch(52.7% 0.154 150.069)"
  go-green-wash: "oklch(98.2% 0.018 155.826)"
  stop-red: "oklch(57.7% 0.245 27.325)"
  stop-red-deep: "oklch(50.5% 0.213 27.518)"
  stop-red-wash: "oklch(97.1% 0.013 17.38)"
  check-amber: "oklch(55.5% 0.163 48.998)"
  check-amber-bright: "oklch(76.9% 0.188 70.08)"
  check-amber-wash: "oklch(98.7% 0.022 95.277)"
  receipt-white: "#ffffff"
  counter-floor: "oklch(98.5% 0.002 247.839)"
  shelf-grey: "oklch(96.7% 0.003 264.542)"
  hairline: "oklch(92.8% 0.006 264.531)"
  field-line: "oklch(87.2% 0.01 258.338)"
  quiet-ink: "oklch(55.1% 0.027 264.364)"
  body-ink: "oklch(44.6% 0.03 256.802)"
  strong-ink: "oklch(37.3% 0.034 259.733)"
  till-ink: "oklch(21% 0.034 264.665)"
  night-panel: "oklch(27.8% 0.033 256.848)"
  night-floor: "oklch(21% 0.034 264.665)"
typography:
  display:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.2
  headline:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.33
  title:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.55
  body:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.33
  key-chip:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.33
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-success:
    backgroundColor: "{colors.go-green}"
    textColor: "{colors.receipt-white}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
    height: "40px"
  button-success-hover:
    backgroundColor: "{colors.go-green-deep}"
  button-action:
    backgroundColor: "{colors.counter-blue}"
    textColor: "{colors.receipt-white}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
    height: "40px"
  button-action-hover:
    backgroundColor: "{colors.counter-blue-deep}"
  button-outline:
    backgroundColor: "{colors.receipt-white}"
    textColor: "{colors.till-ink}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
    height: "40px"
  button-hold:
    backgroundColor: "{colors.check-amber}"
    textColor: "{colors.receipt-white}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
  input-field:
    backgroundColor: "{colors.receipt-white}"
    textColor: "{colors.till-ink}"
    rounded: "{rounded.lg}"
    padding: "8px 12px"
    height: "40px"
  input-scan:
    backgroundColor: "{colors.receipt-white}"
    textColor: "{colors.till-ink}"
    typography: "{typography.title}"
    rounded: "{rounded.lg}"
    height: "56px"
  card:
    backgroundColor: "{colors.receipt-white}"
    textColor: "{colors.till-ink}"
    rounded: "{rounded.xl}"
    padding: "24px"
  pos-header:
    backgroundColor: "{colors.counter-blue}"
    textColor: "{colors.receipt-white}"
    padding: "12px 24px"
  key-chip:
    textColor: "{colors.receipt-white}"
    typography: "{typography.key-chip}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
  status-chip-good:
    backgroundColor: "{colors.go-green-deep}"
    textColor: "{colors.receipt-white}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  status-chip-bad:
    backgroundColor: "{colors.stop-red-deep}"
    textColor: "{colors.receipt-white}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
---

# Design System: PCINET

## Overview

**Creative North Star: "The Busy Counter"**

Every screen is designed for a cashier with a queue of customers waiting, a barcode scanner in one hand, and no time to look for the mouse. The interface stays out of the way: white work surfaces on a pale grey floor, dark ink for anything that must be read, and one strong blue for the frame and for actions. Colour carries meaning, never decoration. Green means go or money in, red means stop or a problem, amber means wait and check. A cashier should be able to read the state of a sale from across the counter.

Density is high but orderly. Lists, carts and grids are packed so that more lines fit on screen, while the numbers that matter (totals, change, quantities) are the largest and heaviest text on the page. Every action button shows its keyboard shortcut on the button itself, and each page has a short hint line listing its keys, because the keyboard is the main tool (see PRODUCT.md, Product Principles).

The same system runs the owner's and office pages: reports, approvals and DevExtreme data grids. Those pages use the same white cards, grey ink and status colours at a calmer pace, and must also work on a phone.

**Key Characteristics:**
- White cards with 2px light-grey borders on a near-white floor; Counter Blue frames the page.
- Status colours are semantic and fixed: green go, red stop, amber check, blue info or action.
- Big, bold numbers for money and quantities; small, quiet labels.
- Shortcut keys shown on the buttons as small monospace chips.
- Light and dark mode both supported (dark: deep slate panels, light grey ink).

## Colors

A cool, practical palette: blue-grey neutrals, one strong royal blue, and three status colours used with fixed meanings. Values are Tailwind CSS v4 palette colours (OKLCH), which are what the code actually uses.

### Primary
- **Counter Blue** (`counter-blue`, Tailwind blue-600): the POS header bar, primary actions that are not "save money" actions (search, load, retrieve), links, selected items, and the focus colour of inputs. **Counter Blue Deep** (blue-700) is its hover and pressed state and the end of the header gradient.
- **Counter Blue Wash / Line** (blue-50 / blue-200): the background and border of selected rows, info panels and highlighted cards.

### Secondary (status colours, fixed meanings)
- **Go Green** (green-600, deep green-700): Save, Create, Complete Sale, money in, Online, FREE items, the success button variant. Use green-700 when white text sits on it at small size.
- **Stop Red** (red-600, deep red-700, wash red-50): Delete, Void, errors, Offline, shortages, negative stock.
- **Check Amber** (amber-700 for text and solid fills, amber-500 for borders and icons only, wash amber-50): Hold, warnings, pending approvals, low stock, cash float notices.

### Neutral
- **Receipt White** (#ffffff): cards, inputs, dialogs, the cart.
- **Counter Floor** (gray-50) and **Shelf Grey** (gray-100): page background and secondary panels, table header rows, disabled fields.
- **Hairline** (gray-200): card borders and dividers. **Field Line** (gray-300): input borders.
- **Till Ink** (gray-900): main text, totals, prices. **Strong Ink** (gray-700): labels. **Body Ink** (gray-600): secondary text and hint lines. **Quiet Ink** (gray-500): the faintest text allowed on white (empty states, notes, struck-through old prices).
- **Night Panel** (gray-800) and **Night Floor** (gray-900): dark-mode cards and page; text becomes gray-100 and gray-300.

### Named Rules
**The One Meaning Rule.** A status colour means one thing everywhere. Green is never used for a warning, amber never for success, red never for a neutral highlight. If a new state does not fit go, stop, check or info, it stays neutral grey.

**The Readable Ink Rule.** Text on white is gray-500 or darker (at least 4.5:1). White text sits only on the deep shades (blue-600/700, green-700, red-700, amber-700); never white on amber-500, green-500 or any 300-or-lighter shade.

## Typography

**Body Font:** Inter (with ui-sans-serif, system-ui fallback)
**Label/Mono Font:** the system monospace stack, only for shortcut-key chips, codes and SKUs

**Character:** one plain, highly legible sans for everything. Hierarchy comes from size and weight, not from a second typeface.

### Hierarchy
- **Display** (700, 1.875rem / 30px): the one big number per screen, such as the sale total or the change due.
- **Headline** (700, 1.5rem / 24px): page titles and the business name in the POS header.
- **Title** (600, 1.125rem / 18px, up to 1.25rem / 20px in the POS scan box): card titles, dialog titles, the scan/search input text.
- **Body** (400, 0.875rem / 14px): table cells, form fields, list rows. On phones, inputs stay at 16px so the browser does not zoom in.
- **Label** (600, 0.75rem / 12px): field labels, column headers, hint lines, badges.

### Named Rules
**The Biggest Number Wins Rule.** On any money screen, the amount the cashier must act on is the largest and boldest text. Labels next to numbers stay small.

**The Tabular Numbers Rule.** Prices, totals, quantities and clocks use tabular figures (`tabular-nums`) so columns line up and digits do not jump while they change.

## Layout

Built on Tailwind's 4px spacing scale. Common steps: 8px between related controls, 12–16px inside panels, 24px inside cards and between sections.

- **POS:** full-height screen with no page scroll. A fixed header bar on top, the scan/search row under it (it wraps to a second line on narrow screens; the search box keeps at least 22rem), then a product area on the left and the cart and payment panel on the right.
- **Dashboard pages:** a collapsible left sidebar plus a content area on a soft blue-to-indigo tinted floor (`from-slate-50 via-blue-50 to-indigo-50`). Content is built from cards; reports and lists use one DevExtreme data grid each.
- **Responsive:** every page must work on a phone (the owner checks branches from one). Grids get top and bottom scrollbars that stay in step, and paging with 10/25/50/100 rows (default 25). Totals rows always cover all rows, not only the visible page.

**The No-Mouse Rule.** Layout order follows typing order: search, then Enter, then quantity, then Enter, then the next item, then Ctrl+Enter to save. Focus moves on its own to the next place the user types.

## Elevation & Depth

Hybrid: surfaces are separated mainly by 2px light borders and white-on-grey tone, and shadows add a gentle lift. Shadows are Tailwind's standard soft, offset shadows, never coloured glows.

### Shadow Vocabulary
- **Resting** (`shadow-sm`): buttons, inputs, flat panels.
- **Card** (`shadow-md`, `shadow-lg` on hover): cards and product tiles.
- **Bar** (`shadow-xl`): the POS header bar.
- **Overlay** (`shadow-2xl`): search dropdowns, popovers and dialogs that float above the page.

**The Border-First Rule.** Every card and input has a visible border, so the layout still reads when shadows are faint on cheap counter monitors.

## Shapes

Gently rounded and consistent. Buttons, inputs and most panels use 8px corners (`rounded-lg`, by far the most used radius). Cards use 12px (`rounded-xl`). Small badges and key chips use 4px. Status chips, avatars and round icon buttons are fully rounded. Borders are 2px on cards, inputs and outline buttons, which gives the UI a firm, tactile look.

## Components

### Buttons
Clear, tactile and labelled with their shortcut key.
- **Shape:** 8px corners, 40px tall (36px `sm`, 44px `lg`), semibold 14px text, press feedback (`active:scale-[0.98]`).
- **Save / Create / Complete Sale:** the `success` variant, Go Green with white text, hover green-700, `min-w-32` in dialogs, spinner and disabled state while saving.
- **Other actions:** solid Counter Blue with white text (POS toolbar), or the `outline` variant (white, 2px grey border) for Export, Edit, Delete and Cancel. Outline buttons tint on hover by meaning: green for exports, blue for edit/print, red for delete/PDF.
- **Hold:** Check Amber (amber-700) with white text.
- **Shortcut chip:** each action button ends with a small monospace key chip (white text on a translucent white tile, 1px border, 4px radius), for example `F5`, `Alt+I`, `Ctrl+Enter`. The same key goes in the button's tooltip and in `aria-keyshortcuts`.
- **Known gap:** the `default` variant uses `bg-primary`, which currently does not render (see Do's and Don'ts). Use `success`, `outline` or an explicit blue until the theme tokens are fixed.

### Chips / Badges
- **Status chips:** fully rounded, white 12px semibold text on the deep shade of the status colour (green-700 Online/branch, red-700 Offline).
- **Item badges:** 4px corners, for example FREE (green-700) and SERIAL (blue-700) on cart lines.

### Cards / Containers
- **Corner Style:** 12px.
- **Background:** Receipt White (dark mode: gray-800).
- **Border:** 2px Hairline (dark mode: gray-700).
- **Shadow Strategy:** Card shadow, lifted on hover.
- **Internal Padding:** 24px.

### Inputs / Fields
- **Style:** white field, 2px Field Line border, 8px corners, 40px tall, 14px text, gray-500 placeholder.
- **Focus:** border turns blue-500 with a soft 2px blue ring.
- **Error / Disabled:** red-500 border and a red ring for errors (`aria-invalid`); 50% opacity on a grey background when disabled.
- **POS scan box:** a larger version (56px tall, 20px semibold text, blue-400 border, blue-600 on focus) that has focus whenever the POS is idle.

### Navigation
- **Sidebar:** white (dark: gray-800) with grouped, collapsible menu sections filtered by permission. A built-in menu search (grey field, blue focus ring) at the top, and a round blue collapse button on its edge.
- **Tabs:** always a real tab bar with a clearly highlighted open tab (DevExtreme tabs, restyled for dark mode in `globals.css`).

### POS Header (signature component)
A full-width Counter Blue bar (gradient blue-600 to blue-700, Bar shadow) holding the business name from the login session, the branch and online/offline chips, a live Philippine-time clock, and the shift and sales summary on a slightly darker translucent blue panel with near-white labels.

### Data Grid (signature component)
One shared DevExtreme grid for every list and report: top and bottom scrollbars kept in step, paging (10/25/50/100, default 25, "Showing X–Y of Z", Previous/Next with "Page N of M"), totals over all rows, and Print, PDF and Excel export.

## Do's and Don'ts

### Do:
- **Do** show the shortcut key on every action button and keep a one-line key hint on every entry page.
- **Do** use `variant="success"` for Save/Create/Submit, `outline` for Export/Edit/Delete/Cancel, and `icon-sm` outline buttons with a `title` for row actions.
- **Do** keep text on white at gray-500 or darker, and put white text only on the 600/700 shades.
- **Do** give every colour a `dark:` partner: white becomes gray-800, gray-900 text becomes gray-100, gray-200 borders become gray-700.
- **Do** use `tabular-nums` for money, quantities and times.

### Don't:
- **Don't** use a status colour for decoration, or two status colours for the same meaning.
- **Don't** put white text on amber-500, green-500 or any 300-or-lighter shade, and don't put light-grey text (gray-400 or lighter) on white.
- **Don't** make a button look like a label: every button has a filled background or a visible 2px border.
- **Don't** rely on the shadcn theme tokens (`bg-primary`, `text-muted-foreground`, `bg-accent`, `bg-card`) until they are fixed. In `src/app/globals.css` they hold bare HSL numbers (for example `30 45% 50%`) that are passed straight to Tailwind as colours, so the browser ignores them. Use explicit Tailwind palette colours instead.
- **Don't** expect the font to change by editing `--font-sans` alone: it points to `--font-geist-sans`, which is never loaded, while the root layout loads Inter as `--font-inter`. Fixing it means pointing `--font-sans` at `--font-inter` and checking pages afterwards.
