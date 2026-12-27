---
name: MansuTRENDZGh POS
description: Swiss Commercial. A flat, precise retail and wholesale workspace with one typeface, tabular figures and a single Mansu magenta accent.
colors:
  brand: "#DC147E"
  on-brand: "#FFFFFF"
  brand-ink: "#B31365"
  brand-soft: "#FCE9F3"
  canvas: "#F7F5F6"
  surface: "#FFFFFF"
  surface-sunken: "#F1EEF0"
  ink: "#1C1A1C"
  ink-2: "#4A454A"
  muted: "#6B656B"
  line-control: "#8C858A"
  line: "#E7E2E5"
  line-strong: "#D3CCD0"
  success: "#1F6B47"
  success-soft: "#E9F4EE"
  warning: "#8A5A12"
  warning-soft: "#FDF3E1"
  danger: "#B42335"
  danger-soft: "#FCEBED"
  focus: "#1C1A1C"
typography:
  figure-xl:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "36px"
    fontWeight: 700
    lineHeight: 1.1
    fontFeature: "tnum"
  figure-lg:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.15
    fontFeature: "tnum"
  page:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.25
  page-compact:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.25
  section:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.35
  title:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  table:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "tnum"
  label:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.4
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  full: "999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "10": "40px"
  "12": "48px"
components:
  button-charge:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.on-brand}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "0 20px"
    height: "56px"
  button-primary:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.on-brand}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.brand-ink}"
    textColor: "{colors.on-brand}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.ink}"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "40px"
  button-danger:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.danger}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  button-disabled:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.muted}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "40px"
  table-header:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.muted}"
    typography: "{typography.label}"
    padding: "0 12px"
    height: "40px"
  table-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.table}"
    padding: "8px 12px"
    height: "48px"
  table-row-selected:
    backgroundColor: "{colors.brand-soft}"
    textColor: "{colors.ink}"
  panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "24px"
  nav-item:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: "40px"
  nav-item-active:
    backgroundColor: "{colors.brand-soft}"
    textColor: "{colors.brand-ink}"
  badge-success:
    backgroundColor: "{colors.success-soft}"
    textColor: "{colors.success}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    height: "24px"
  badge-warning:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.warning}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    height: "24px"
  badge-danger:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.danger}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    height: "24px"
---

# Design System: MansuTRENDZGh POS

> **Source of authority.** The approved visual direction is
> [`design-system/mansutrendz-pos/MASTER.md`](design-system/mansutrendz-pos/MASTER.md) (UI UX Pro Max,
> reviewed 4 Dec 2026). This file documents how the application implements it. The frontmatter tokens
> above are **identical in name and value** to MASTER.md; if they ever differ, MASTER.md wins and this
> file is corrected. Change MASTER.md first, then this file, in the same commit. Page-specific rules
> live in `design-system/mansutrendz-pos/pages/` and override both for that page only.
>
> **Implementation status:** the direction is approved and **partly built**. The app shell, every
> page header, the point of sale and its dialogs (option picker, scanner, held sales, confirm,
> payment, receipt), Sales history / Orders, Inventory and Stock control with their dialogs, and the sign-in screens now use it (`src/tokens.css`,
> `src/shell.css`, `src/register.css`, `src/records.css`); the other
> page bodies and dialogs still follow the earlier stacked themes. See [Implementation status](#implementation-status) at the
> end. New code uses the tokens in this file, never the legacy values.

## Overview

**Creative North Star: "The Counter Ledger"**

The POS should feel like a well-kept ledger on a clean shop counter: white pages, fine rules, numbers that line up, and one mark of the house colour where a decision is signed. It is software for people who sell all day, so speed, legibility and certainty come before atmosphere. The Mansu identity lives in the magenta "M" and in the single magenta action on each screen, not in decoration.

Density is calm on the counter and standard in the back office: the counter screen (1366×768) shows at least two full rows of products and a complete cart; back-office tables show many rows without feeling cramped, because type is one family, figures are tabular and every gap comes from one 4px scale. Surfaces are flat. Depth is the step from the warm-grey canvas to white panels, plus a shadow only on things that float (dialogs, menus, toasts).

This direction deliberately does not copy the online shop's boutique theme (rose-tinted ground, Playfair Display, 20px soft cards). That look serves shoppers browsing; the POS serves staff operating. It keeps the shop's deep rosé as its pink text colour and the logo's magenta as its accent.

**Key Characteristics:**
- One typeface (Manrope), tabular figures, nothing below 12px
- One accent (Mansu Magenta) reserved for the primary decision
- Flat white panels on a warm-grey canvas, 1px hairlines, 6–8px corners
- Sentence-case labels; no eyebrows, no hero banners, no stat-tile walls
- Status in words with a dot, never colour alone
- Motion only to confirm a state change

## Colors

A near-neutral, very slightly warm palette with one saturated brand accent and three status colours.

### Primary
- **Mansu Magenta** (`brand`): the logo colour. Fill of the primary and charge buttons, the 3px active-navigation marker, the brand mark and the current-period bar in charts. White text on it passes AA (4.72:1).
- **Deep Rosé** (`brand-ink`): hover and pressed state of magenta buttons; the only pink allowed as text (6.57:1 on white). Same family as the online shop's accent.
- **Rosé Wash** (`brand-soft`): background of the active nav item, selected table row and selected chip.

### Neutral
- **Counter Paper** (`canvas`): the app ground behind panels.
- **White** (`surface`): panels, tables, dialogs, inputs.
- **Ledger Grey** (`surface-sunken`): table header row, toolbars, read-only fields, row hover, disabled buttons.
- **Ink** (`ink`): all body text, headings and figures. Also the focus ring (`focus`).
- **Ink Soft** (`ink-2`): secondary text, quiet buttons, chart bars.
- **Muted** (`muted`): meta lines, hints, placeholders, table headers. The lightest colour text may ever use.
- **Control Line** (`line-control`): borders of inputs, selects, checkboxes and secondary buttons (3.6:1, meets non-text contrast).
- **Hairline** / **Hairline Strong** (`line`, `line-strong`): row rules, panel borders, dividers.

### Status
- **Paid Green** (`success` on `success-soft`): paid, in stock, completed, positive variance.
- **Ledger Amber** (`warning` on `warning-soft`): low stock, awaiting payment, stale data, needs review.
- **Void Red** (`danger` on `danger-soft`): out of stock, failed, cancelled, refunds, negative variance, destructive actions.

### Named Rules
**The One Magenta Rule.** Magenta marks the decision on a screen: the primary or charge button and the active nav item. It never colours numbers, headings, icons or decoration, and covers under 10% of any screen.

**The Ink Numbers Rule.** Money and counts are ink. A figure becomes red only when negative or failed and amber only when it needs attention, and then it also carries a word.

**The No-Tint Rule.** The page ground is Counter Paper, not a rosé tint. Pink backgrounds exist only as Rosé Wash on a selected item.

## Typography

**Font:** Manrope (self-hosted, `@fontsource/manrope`, 400/500/600/700), fallback `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. One family for titles, body, labels and figures.

**Character:** geometric-grotesque shapes that echo the logo's "M", open counters that stay readable at 12–13px on a counter screen, and true tabular figures (`tnum`) so money columns align.

### Hierarchy
- **Figure XL** (700, 36px, 1.1, tabular): change due and amount due in the payment dialog.
- **Figure L** (700, 28px, 1.15, tabular): cart total, KPI values (max four per screen).
- **Page** (700, 24px, 1.25; 20px on phones): the h1 of each page.
- **Section** (600, 18px, 1.35): panel and dialog titles.
- **Title** (600, 16px, 1.4): subsections, product name in detail, charge-button label (at 18px).
- **Body** (400–500, 14px, 1.5): default text, form values, cart lines. Prose max 72ch.
- **Table** (400–500, 13px, 1.45, tabular): table cells and dense lists.
- **Label** (600, 12px, 1.4, sentence case): form labels (13px), table headers, badges, captions.

### Named Rules
**The Twelve-Pixel Floor.** No text in the product is smaller than 12px: not badges, not the tab bar, not the wordmark.

**The Tabular Rule.** Every amount, quantity, stock count and date column uses `font-variant-numeric: tabular-nums`. Amounts read `GH₵1,234.50`.

**The No-Eyebrow Rule.** No uppercase, letter-spaced kicker labels above titles. The breadcrumb carries context.

## Layout

**Grid and rhythm.** A 4px base with the spacing scale `1`–`12` (4, 8, 12, 16, 20, 24, 32, 40, 48px). Every gap, margin and padding is one of these.

**App shell.** A 240px white sidebar (collapsible to a 64px icon rail) with role-filtered, collapsible groups; a 56px top bar with breadcrumb, command search (Ctrl K), status chip, alerts and account; content on the canvas with 24px page padding (16px on phones). Page header = h1 + optional one-line description on the left, page actions on the right. Every page has its own URL. The sidebar runs brand row → store row → a quiet secondary "Open register" button → grouped directory → Help and account. Alerts and account open as popovers; Escape returns focus to the trigger; "Refresh app" sits in the account menu because a reload clears an unsaved cart.

**Register.** Catalogue (flexible) + cart (380px; 420px at ≥1600px). One toolbar row (search, scan with F2, view toggle, refresh), category chips below with the stock filter, shift chip and selling mode at their end, then a product grid of `auto-fill, minmax(156px, 1fr)` with 3:4 portrait photos (the shop's photo shape), cropped from the top so the whole garment shows: four columns at 1366, one full row and most of the second at 1366×768 when no notice strip is shown. The cart is full height with the total and the charge button pinned at the bottom; the total is visible at every viewport height.

**Back office.** Page header → toolbar (search, filters, count) → optional KPI strip (≤4 linked figures) → table or workspace → detail panel or dialog. Tables use the full width; forms and settings cap at 760px.

**Dashboard (Overview).** Leads with "Needs attention" (unpaid orders, low stock, open shift, recovery queue), each with a count and an action; then at most four KPI figures that each link to their list; then charts with single-hue `ink-2` bars and the current period in magenta, with a table alternative.

**Responsive.**

| Range | Behaviour |
|---|---|
| ≤640px (phone) | Bottom tab bar (max 5, role-dependent, 12px labels); tables become stacked records; dialogs become bottom sheets; register cart opens as a full-screen sheet from a magenta sale bar; content and toasts padded above the bars |
| 641–1080px (tablet) | Drawer navigation; tables scroll inside their panel with a sticky first column and an edge fade; the register cart stays docked down to 821px and opens as a sheet from the same sale bar at ≤820px |
| 1081–1599px (counter, laptop) | Full shell, two-column register. **Primary target: 1366×768** |
| ≥1600px | Wider cart; fonts do not scale up; extra width becomes more columns and rows |

`pointer: coarse` raises controls to 48px whatever the width (the counter PC is a touchscreen). No horizontal page scroll at any width from 320px.

## Elevation & Depth

Flat by default. Depth comes from the canvas → surface step and 1px hairlines. Shadows exist only on things that float above the page.

### Shadow Vocabulary
- **Popover** (`box-shadow: 0 4px 12px rgba(28,26,28,.10)`): menus, popovers, toasts, command palette.
- **Overlay** (`box-shadow: 0 16px 40px rgba(28,26,28,.18)`): dialogs, drawers, bottom sheets, over a scrim of `rgba(28,26,28,.48)`. No backdrop blur.

### Named Rules
**The Flat-At-Rest Rule.** Panels, cards, buttons and rows never carry a shadow, at rest or on hover, and never lift.

## Shapes

Gently squared geometry: `sm` 4px (checkboxes, thumbnails, small badges), `md` 6px (buttons, inputs, selects, chips, segmented controls), `lg` 8px (panels, tables, dialogs, sheets), `full` only for status badges and count pills. Borders are 1px. The only accent stripe in the system is the 3px magenta marker on the active navigation item; coloured side or top stripes on cards, notices or dialogs are not used, and a coloured edge is never combined with a rounded corner.

## Components

Class names are the existing component layer in `src/components.jsx` and the global `.button` classes.

### Buttons
**Calm and roomy.** Solid fill only for the decision, outlines for everything else, generous touch-first spacing on counter surfaces, and no movement beyond confirming a state.
- **Shape:** gently rounded (6px). 48px tall on counter surfaces (register, payment, wholesale, receipt, shifts) and on any touch screen; 40px in back-office screens with a mouse; 32px "small" for desktop table rows only. Adjacent targets sit at least 8px apart.
- **Charge** (`.button.primary.charge`): magenta, 56px, 18px/700 label left and the tabular amount right ("Take payment · GH₵1,248.00"). One per screen.
- **Primary** (`.button.primary`): magenta fill, white 14px/600. One per view region.
- **Secondary** (`.button.secondary`): white, 1px control line, ink text.
- **Quiet** (`.button.quiet`): no border or fill, ink-soft text; for toolbar and tertiary row actions.
- **Danger** (`.button.danger`): white with a red outline and red text; solid red only inside a confirmation dialog.
- **Icon** (`IconButton`): square 40/48px, quiet style, always an `aria-label` and tooltip.
- **Hover / pressed:** primary → Deep Rosé; secondary and quiet → Ledger Grey; 150ms colour transition, no movement.
- **Focus:** 2px ink ring, 2px offset, on every button.
- **Disabled:** Ledger Grey fill, muted text, and the reason shown on one line directly below.

### Chips
- **Style:** 40px (48px on counter surfaces and touch), 8px apart, 6px radius, white with control-line border, ink 13px/600; count in a muted tabular figure.
- **State:** selected = Rosé Wash fill, Deep Rosé text and border. Used for ≤5 mutually exclusive filters (register categories scroll horizontally).

### Section tabs

One row of underlined tabs directly above a panel when a page has two to four views of the same data (Stock control: levels, count, history). 40px (48px on touch), 14px/600 sentence case, muted until selected, then ink with a 2px `--brand-ink` underline; a 1px `--line` rule under the row; Arrow keys, Home and End move focus (roving `tabindex`). Never pills or filled black tabs; filters are chips, not tabs. Spec: MASTER.md "Section tabs".

### Cards / Panels
- **Corner Style:** 8px.
- **Background:** white on the canvas.
- **Shadow Strategy:** none (see Elevation & Depth).
- **Border:** 1px hairline.
- **Internal Padding:** 24px (16px inside phone bottom sheets); header 20px × 24px, separated by a hairline.
- A panel groups a set of controls or one table. Never a panel inside a panel, never a panel around a single number.

### Inputs / Fields
- **Style:** 40px in back-office screens, 48px with 16px text on counter surfaces and touch, white, 1px control line, 6px radius, 14px ink text; label above (13px/600), hint below (12px muted).
- **Placeholder:** muted, shows an example; never a label and never a value that looks entered.
- **Focus:** 2px ink ring with 1px offset; border turns ink.
- **Error:** red border, red 12px message with icon replacing the hint, `aria-invalid` + `aria-describedby`.
- **Money:** right-aligned, tabular, GH₵ prefix inside the field, `inputmode="decimal"`. Enter submits when valid.
- **Password:** 40px reveal button (eye icon) inside the field's right edge, labelled "Show" / "Hide" with `aria-pressed`.

### Tables (`TableRegion`)
The ledger itself: quiet, aligned, scannable.
- Header row: 40px, Ledger Grey, 12px/600 muted, sentence case, sticky; sortable headers are buttons with an arrow and `aria-sort`.
- Rows: 48px (40px dense), 13px ink, hairline rules, no zebra; hover Ledger Grey; selected Rosé Wash.
- Numbers right-aligned and tabular; the name column first (32px thumbnail + name linking to detail); status column uses the status badge.
- One action pattern: at most one small secondary button plus an overflow menu. Interim, until a menu component exists: one secondary state action, quiet view actions (Details, View quote), and a danger icon button for cancel that confirms first (MASTER.md "Tables").
- SKUs shown in full or middle-truncated with a copy action.
- Toolbar above: search (flex) → filters → item count.
- Tablet: scroll inside the panel, sticky first column, edge fade. Phone: stacked records.
- Loading = skeleton rows; empty and error states replace the body, keep the toolbar.

### Status badge (`StatusBadge`, `Badge`)
Pill, 24px, 12px/600, soft background with strong text in the state colour and a leading 6px dot; the text names the state ("Paid", "Awaiting payment", "Low stock · 3 left").

### Notices (`Notice`)
Standing facts (demo, read-only) use one quiet line on Ledger Grey with an info icon. Amber and red notices appear only for abnormal states, beside what they affect, with an action. Never more than one notice above page content.

### Dialogs (`Modal`)
8px corners, white, overlay shadow over the scrim; header / body (24px padding) / footer with the primary action on the right. A modal stack: Escape closes only the top dialog, focus is trapped and returned, and the background is inert (not yet built: the background is covered by the scrim but not marked `inert`). In-app confirmations only (`ConfirmDialog`: Cancel + a filled danger action; `window.confirm` remains on screens not yet migrated). Phones get bottom sheets. A disabled primary action shows its one-line reason in the footer.

### Toast (`Toast`)
Ink background, white 14px text, optional Undo; bottom centre, above any bottom bar; 4s, paused on hover or focus; `role="status"`.

### Navigation
- **Sidebar:** 40px items, 14px/500 ink-soft text with 18px Lucide icons; hover Ledger Grey; active = Rosé Wash background, Deep Rosé text and the 3px magenta marker. Group labels 12px/600 muted, sentence case.
- **Top bar:** white, 56px, hairline below.
- **Phone tab bar:** 64px plus safe area, ≤5 items, 22px icon + 12px/600 label, active Deep Rosé.

### Sign-in
Boot, sign in and set password share one frame: a centred 400px column on the canvas with the sidebar's brand row, one white panel (h1 28px/700, 14px muted lead, 48px fields, one full-width magenta primary) and a 12px muted footnote. No marketing panel, eyebrow, serif or entrance animation; phones top-align the column.

### Charge bar and cart (signature)
The register's cart is the one place type gets large: the amount due in Figure L, the charge button in magenta at 56px, change due in Figure XL in the payment dialog. Cart lines use 48px quantity steppers and a separate visible remove icon button (one action is not worth an overflow menu; an Undo toast is not built yet, so Clear sale confirms first). "Held sales" sits in the cart header. The charge button's disabled reason sits beneath it on one line. In the payment dialog the methods are Cash, MoMo, Bank transfer and Card in one row of four (a 2×2 grid on phones), with Cash preselected; MoMo, Bank transfer and Card take an optional reference; cash received is a 56px right-aligned field with a GH₵ prefix, up to four quick-cash amounts, and change due or "Short by" announced live. The option picker preselects nothing unless only one option can be sold, and orders sizes XXXS→5XL. At ≤820px the same magenta sale bar ("View sale · 3 items") opens the cart sheet.

Optional buyer details (5 Dec 2026): the cart's Customer button opens Name and Phone fields under the cart tools, and the wholesale quote has Buyer name and Buyer phone side by side. Both are optional; an invalid phone (not 9 to 15 digits) shows its own red line and the charge button's reason says to fix or clear it. The details print on the receipt, show in Sales history (with a `tel:` link in Order details) and go to the WooCommerce order's billing name and phone.

### Receipt
The receipt (`ReceiptPaper` in `src/Checkout.jsx`, styled by `src/receipt.css` under `.receipt-paper.rx`) prints on thermal paper, so it uses ink only with no grey text or fills; hierarchy is size, weight and capitals, in em. Thermal text fills the paper like the shop's previous till: 80 mm prints 76 mm wide at 13.5px, 58 mm prints 54 mm wide at 10px (2mm page margin, 1mm padding), and the screen preview matches; A4 stays 13px. Banners, then the business header (name with no subtitle, address lines, Tax No., every phone on one line, email), a solid rule, Receipt / Date (with year) / Cashier rows (Order No. only when the receipt number does not already carry it), the Customer or Buyer block when entered, "ITEMS · n" counting product lines, each item as name, option, then qty × unit with the amount on the right, Subtotal and tax only when taxed, the TOTAL between two solid rules, the payment rows, the payment note where the mode has one (no thank-you or tagline lines; platform shops keep their own footer text), and a full-width Code 128 barcode of the receipt number (`src/barcode.js`). Phone numbers display grouped ("024 123 4567") on the receipt, in Sales history and in the cart. The legacy in-store cash receipt keeps its old look.

### Motion
Transitions use `cubic-bezier(.2,0,0,1)`: 100ms press, 150ms hover/focus colour, 180ms dialog/sheet/toast enter, 120ms exit, animating only opacity and transform. A newly added cart line gets a brief Rosé Wash fade. There are no entrance, stagger, scroll, hover-lift, scale or blur effects. Reduced motion keeps only a ≤100ms opacity change.

## Do's and Don'ts

### Do:
- **Do** use only the tokens in this file; they mirror MASTER.md exactly.
- **Do** give each view region one magenta primary action and keep numbers in ink.
- **Do** set every figure in Manrope with tabular numerals and `GH₵` + two decimals.
- **Do** keep the cart total and charge button visible at 1366×768 and every other size.
- **Do** show status as a word with a dot or icon, and the reason under every disabled action.
- **Do** keep focus visible (2px ink ring) and the whole sale possible from the keyboard and scanner.
- **Do** test on an isolated `POS_MODE=demo` data folder at 390, 820, 1366×768 and 1920 (`npm run test:browser`, `npm run test:a11y`), never against the live shop.

### Don't:
- **Don't** use a serif or display face anywhere, including money and page titles.
- **Don't** put uppercase letter-spaced eyebrows above titles, hero banners, motivational copy or stat-tile walls.
- **Don't** use text smaller than 12px.
- **Don't** add shadows, lifts, stagger or entrance animations, or backdrop blur.
- **Don't** put magenta on figures, headings or decoration, or tint the page ground pink.
- **Don't** nest panels, or add coloured side/top stripes to cards, notices or dialogs.
- **Don't** pre-select a size or quantity unless only one can be sold, or use a placeholder that looks like an entered value. Exception: Cash stays the preselected payment method, because it is the counter's most common method.
- **Don't** use `window.confirm`/`alert`.
- **Don't** introduce a colour, radius, font or spacing value that is not in this file.

## Implementation status

**Built and conforming (4 Dec 2026): the app shell and page headers.** `src/tokens.css` (imported first) holds exactly the frontmatter tokens. Eight token names (`brand`, `brand-ink`, `brand-soft`, `surface`, `ink`, `muted`, `line`, `danger`) still carry legacy values in the older sheets, so their new values apply only inside elements with the `ds` class. A region migrates by adding `ds` and moving its rules onto the tokens. Opted in so far: sidebar and drawer, top bar with the alerts and account popovers, page switcher (Ctrl K), demo and read-only strip, footer, phone tab bar, and `PageHeading` (eyebrows and page icons are no longer rendered). The styling lives in `src/shell.css`, imported last. The detector reports 0 findings on the shell files; `test:a11y`, `test:design`, `test:browser` and the unit tests pass on an isolated demo. Structure for the sidebar and the alerts popover was adapted from two 21st.dev references (wensity/sidebar, navedux/illos-notifications-popover), rebuilt in plain React with no new dependencies. **Built and conforming (4 Dec 2026): the point of sale and payment.** The register page and its dialogs (option picker, scanner, held sales, `ConfirmDialog`, payment, receipt) carry `ds`; their styling lives in `src/register.css`, imported after `shell.css`, with control sizes `--control-sm/md/lg/xl` (32/40/48/56) and `--cart-width` (380/420). `Modal` keeps a stack so Escape closes only the top dialog. Behaviour, API calls and permissions are unchanged. 21st.dev was searched for POS cart, payment-method and option-picker patterns; no component was installed, because none fitted the documented layout better, so there are no new dependencies. The detector reports 0 findings on these files; the unit tests and all browser suites pass on an isolated demo. Not yet built: Undo after remove, background `inert`, cart persistence across a reload, collapsing the receipt printer settings.

**Built and conforming (4 Dec 2026): Sales history and Orders.** The `Sales` page carries `records-page ds`; `src/records.css` (imported after `register.css`) is the reusable records layer: flat panel, toolbar (search, selects, count), sticky sentence-case headers, right-aligned tabular amounts, dot status badges, the interim row-action pattern, stacked records on phones, and the Order details dialog. Page specifics are in `design-system/mansutrendz-pos/pages/sales.md`. Cancel unpaid order now confirms in `ConfirmDialog` instead of `window.confirm`. The detector reports 0 findings; unit and browser suites pass on an isolated demo. 21st.dev was searched for transaction tables and order-detail panels; the Orders Table (infiniterraetincelle) and Invoice History Table (cnippet-dev) informed column order and the quiet "View" action, and no component was installed. Not yet built: skeleton loading rows, sortable headers, the tablet edge fade, a row overflow menu.

**Built and conforming (4 Dec 2026): Inventory.** The page carries `records-page ds` and reuses `src/records.css`, whose table rules now apply to any `.responsive-table` inside a records page. New in the layer: the KPI strip (four plain figures, each a button to its filtered list), filter chips in the toolbar, full-length SKUs, a compact stacked record per option on phones, and the private wholesale price dialog with a GH₵ money field. Removing a private price default confirms in `ConfirmDialog` instead of `window.confirm`. Page specifics are in `design-system/mansutrendz-pos/pages/inventory.md`. The detector reports 0 findings. 21st.dev was not searched again: the Sales table references already cover this structure and nothing new was needed. Not yet built: grouping options under their product, skeleton loading rows, sortable headers.

**Built and conforming (4 Dec 2026): Stock control.** The page carries `records-page ds` and reuses the records layer and the Inventory KPI strip (the stock value is now ink, not magenta, and each figure opens its filter). New: section tabs (MASTER.md "Section tabs") with full tablist keyboard support, one panel per tab with the toolbar inside it, product group rows with option rows indented beneath, Receive as the one secondary row action with Remove, Count, Price and History quiet, a ds adjust dialog (segmented Receive / Remove / Set, Now → After preview in sans figures), a GH₵ money-field price dialog, a ds phone action sheet, and the count sheet confirming in `ConfirmDialog` instead of `window.confirm`. The "website → WooCommerce ← POS" diagram and the duplicate demo notice are removed; the demo explanation sits in the table footer. Legacy rules only Stock control used were deleted from `src/stock-control.css`; Purchasing and Returns keep the shared `.stock-tabs` rules. Page specifics are in `design-system/mansutrendz-pos/pages/stock-control.md`. The detector reports 0 findings. 21st.dev was searched for stock adjustment and inventory tables; the Inventory Table (Spectrum UI) confirmed plain quantities with quiet status, and no component was installed. Not yet built: an overflow menu for the quiet row actions, skeleton loading rows, sortable headers, and the same tab styling on Purchasing and Returns.

**Built and conforming (4 Dec 2026): Sign-in.** Boot, sign in and the forced password change are rendered by `src/AuthScreens.jsx` (`BootScreen`, `SignInScreen`, `SetPasswordScreen`) and styled by `src/auth.css` under `auth-screen ds`; App.jsx keeps every handler, so sign-in, demo entry, password change and install are unchanged. The dark editorial panel, eyebrows, serif headings, black button and entrance animations are gone. Password fields gained a reveal button, and the password screen gained a quiet Sign out that calls the existing `logout`. Page specifics are in `design-system/mansutrendz-pos/pages/sign-in.md`. The detector reports 0 findings. 21st.dev was searched for login cards; the Login Card (mohammadshehadeh/login-01) informed the centred card, in-field reveal and footnote, and no component was installed. The legacy `.login-*` and `.boot-screen` rules are now unused and can be deleted in a later clean-up. Everything below still describes the remaining page bodies and dialogs.

Audited 4 Dec 2026 against the shipped code (see `docs/UI-AUDIT-2026-12-04.md`) and re-scanned in the `/impeccable document` refresh the same day: no source changes since, seven `:root` token blocks across five stylesheets (`styles.css` ×3, `workspace-redesign.css`, `register-studio.css`, `counter-system.css`, `mobile.css`), and the detector's 587 off-system values still stand. **Status: not conforming.** The app loads six global stylesheets in order (`src/main.jsx`: `styles.css` → `studio.css` → `workspace-redesign.css` → `mobile.css` → `register-studio.css` → `counter-system.css`), and the later sheets override the earlier ones. The values below are what renders today; they are legacy values to remove, **not** tokens.

| Token (target) | Shipped today | Defined in | Status |
|---|---|---|---|
| `brand` #DC147E | `--brand` #DC147E, then overridden to **#2f3437** | `styles.css:12` → `workspace-redesign.css:24` | Conflict |
| Primary button = brand | Charcoal **#323537** fill, hover #191b1c | `workspace-redesign.css:55` | Not conforming |
| `ink` #1C1A1C | #242124 → **#2b2d30**; register #1d2224 (`--counter-ink`), admin #1d2224 (`--sys-ink`) | `styles.css:10`, `workspace-redesign.css`, `register-studio.css:13`, `counter-system.css:14` | Three parallel token sets |
| `muted` #6B656B / placeholder | #6b6d73; placeholder `--faint` **#7e8087 (3.9:1, fails AA)** | `workspace-redesign.css` | Not conforming |
| `line` #E7E2E5 | #e9e9e7 / #e6e3de / #eeeeeb | several | Not conforming |
| `canvas` #F7F5F6 | #f7f7f5 / #f7f5f1 | `workspace-redesign.css`, `register-studio.css` | Not conforming |
| Status colours | sage #24724e, amber #92631e, danger #aa393d (+ legacy `--sage`, `--amber`, `--brass`, `--wine` aliases) | `workspace-redesign.css` | Rename to `success`/`warning`/`danger`; remove aliases |
| `focus` #1C1A1C | slate-blue #57799f; brass and pink rings in older sheets | `workspace-redesign.css:51`, `styles.css:21`, `studio.css:13`, `register-studio.css:67` | Three ring colours |
| Font: Manrope only | **DM Sans** body (no tabular figures); **Bodoni Moda** titles and money; Manrope leftovers; Inter in `practice.css` | `workspace-redesign.css:1-4`, `register-studio.css:9-21`, `counter-system.css:11` | Not conforming |
| Text floor 12px | 9–11px in sidebar, badges, tab bar, table headers (10.5px) | many | Not conforming |
| Radius sm/md/lg/full | 3, 6, 8, 9, 10, 12, 14, 15, 16, 18, 999px | detector: 173 off-scale radii | Not conforming |
| Flat surfaces | `--shadow` on cards; modal backdrop `blur(5px)` | `styles.css:16,71` | Not conforming |
| Motion | `mansu-rise` stagger on product cards, notices, cart lines | `styles.css:85-93,104,120` | Remove |
| Tabular figures | `tabular-nums` in 30 rules, but DM Sans ignores it | various | Effective only after the font change |

**Already conforming:** Lucide icons throughout; `prefers-reduced-motion` handled; images lazy-loaded; status badges use text + dot; no page-level horizontal scroll at 320–390px; tables become labelled records on phones; Manrope is already a dependency.

**Migration order** (one token file replaces the stacked themes): (1) create one token stylesheet with exactly the frontmatter tokens and import it first; (2) point `.button`, `Badge`/`StatusBadge`, `Notice`, `Modal`, `TableRegion`, inputs and the shell at the tokens; (3) delete the overridden layers (`workspace-redesign.css` palette block, `register-studio.css` and `counter-system.css` font and token blocks) and legacy aliases; (4) run `impeccable detect` and `npm run test:design`, `test:a11y`, `test:browser` on an isolated demo; (5) update this section to "conforming" per area.

**Keeping the documents in sync.** Any token change goes into MASTER.md first, then this frontmatter and the sidecar `.impeccable/design.json`, in the same commit. Page overrides go in `design-system/mansutrendz-pos/pages/<page>.md` and are listed here when they exist: `sales.md` (Sales history and Orders), `inventory.md` (Inventory), `stock-control.md` (Stock control), `reports.md` (Sales reports, period controls only).
