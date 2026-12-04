---
name: MansutRENDZGH Retail Studio — "Counter" system
description: Ink-and-white fashion-tech selling and operations workspace, Mansu pink kept for money and selection, with truthful data scope and locked trading gates.
colors:
  ink: "#1D2224"            # --sys-ink / --counter-ink: rail, primary buttons, selected tabs, titles
  ink-2: "#2A3033"
  ink-soft: "#4A5154"       # --counter-ink-soft
  on-ink: "#EEF0F0"         # text on the ink rail, sign-in story, toasts
  on-ink-muted: "#A9B0B3"
  sheet: "#FFFFFF"          # --sys-sheet: page, surfaces, dialogs
  ground: "#F7F5F1"         # --sys-ground / --counter-paper: warm paper wells, row hover, previews
  line: "#E6E3DE"           # --sys-line
  line-strong: "#D7D2CB"    # --sys-line-strong: inputs, secondary buttons
  muted: "#636A6D"          # --sys-muted (--counter-muted #6A7174 in the till)
  accent: "#DC147E"         # --counter-accent: Mansu pink, money and selection only
  accent-deep: "#B31365"    # hover and small pink text/figures on white
  success: "#23603F"        # --counter-ok (workspace --sage #24724E)
  warning: "#9A4A0C"        # --sys-warn (badges use --amber #92631E)
  danger: "#AA393D"
typography:
  body: "DM Sans 400–700 (Fontsource), 13.5px"
  display: "Bodoni Moda 500/600 (italic 500 on sign-in), titles and big figures only"
  page-title: "Bodoni Moda 500, 34px (28px on phones)"
  section-title: "Bodoni Moda 500, 24px in surfaces; 26px in dialogs"
  labels: "10–11px, weight 700, uppercase, letter-spacing .1–.14em, muted"
  figures: "Bodoni Moda for totals, stats and stock counts; lining tabular numerals"
rounded:
  sheet: "12px (--counter-radius): surfaces, stat strips, search, notices"
  control: "10px buttons/inputs/selects; 8px small and table actions"
  pill: "999px tabs, filters, badges, top-bar search, quantity steppers"
  ticket: "16px sale panel; 14px charge button, popovers, toasts"
  dialog: "18px"
spacing:
  compact: "8px"
  standard: "12–18px"
  page: "20–27px"
components:
  primary-action: "ink #1D2224 filled, 10px radius, white text"
  money-action: "pink #DC147E filled (charge button, checkout and option-picker confirm, phone sale bar); hover #B31365"
  secondary-action: "white with #D7D2CB border; border turns ink on hover"
  tabs-and-filters: "pills; selected = ink fill, white text"
  surface: "white, one-pixel #E6E3DE border, 12px radius, no shadow"
  status: "text + icon/dot; never color alone"
---

## Identity and implementation

The existing React/Vite POS is the product. Its presentation is the **"Counter" system: ink and white with one accent**, a fashion-tech workroom rather than a generic card dashboard. Mansu pink (`#DC147E`) is reserved for **money and the current selection**: the charge button, in-cart tags, cart count, alert counts, the pink lead figure in Overview/stats (`#B31365`) and the confirm button in the option picker and checkout. Everything else is ink on white: primary buttons, the selected navigation item and selected pills are ink, not pink. Reserve green, amber and red for named operational states.

Bodoni Moda is the display face, used **only** for page/section/dialog titles, empty-state headings and large figures (sale total, amount due, stat tiles, stock quantities). Body, controls and tables are DM Sans. Small labels are uppercase and tracked. Avoid gradients, glass effects, ornate illustrations, gratuitous motion and stacked shadows. The deliberate exceptions are the sale ticket and the pink charge button's soft lift, dialog and popover elevation, and a light blur on the top bar, scrims and the phone tab bar.

Keep real photographs only where the connected Woo catalogue provides them; isolated demo illustrations are clearly labelled. No decorative product imagery is added to admin pages. Prices are GHS, displayed in GH₵ with tabular numerals. Long names, SKUs and translations must wrap rather than forcing page-level horizontal overflow.

### Stylesheet layers

`src/main.jsx` loads, in order (later wins):

1. `src/styles.css`: base tokens (`--paper`, `--brand`, `--rail` …), functional app/print layout and reduced-motion rule. Its pink/Manrope values are now mostly overridden.
2. `src/studio.css`: the earlier white/charcoal/pink Manrope layer. Manrope still shows through in a few of its selectors (receipt brand, wholesale step numbers, `kbd`, help headings).
3. `src/workspace-redesign.css`: DM Sans, neutral token overrides (`--brand` becomes charcoal `#2F3437`), shell/rail sizing, breakpoints, page layouts, the installed-app refresh control and large-monitor zoom.
4. `src/mobile.css`: phones ≤640px only, including the bottom tab bar.
5. `src/register-studio.css`: the Counter till (register, option picker, checkout, receipt) and the `--counter-*` tokens.
6. `src/counter-system.css`: the Counter look for the whole workspace (sign-in, rail, top bar, page headings, buttons, fields, stats, tables, notices, dialogs, toasts, stock levels) with the `--sys-*` tokens.

Layers 4–6 prefix selectors with `html` so lazily loaded page CSS (`stock-control.css`, `product-editor.css`, `purchasing.css`, `setup.css`, `instore.css`) cannot override them; those page files still use the older `--wine`/`--brass` underline tabs and 6px radii, which the Counter layer restyles where it targets them. Put new visual rules in the Counter layers and use `--sys-*` / `--counter-*` tokens; don't add colours to `styles.css` expecting them to win. `src/desktop.css` styles the separate installed desktop shell and still uses the older pink brand mark. The earlier ivory/brass audit in `docs/UI-DESIGN.md` is history, not the current palette.

## Shell and navigation

- A 252px **ink rail** (white text, white selected item with ink text, pink alert count) groups **Workspace, Catalogue, Operations and Administration**. Each group can collapse independently. The entire rail can collapse to a 68px labelled-tooltip icon strip; the setting persists on the device. On short desktop heights, the group list scrolls independently while profile/help remain reachable. This is intentional; don't hide a destination to make every item fit a fixed viewport.
- At widths up to 1080px, use a focus-contained drawer. Escape and the scrim close it; navigation returns focus to the new page and the drawer cannot trap focus after resizing to desktop. At 640px and below a fixed five-item bottom tab bar replaces most header icons (the active tab's icon sits in an ink pill); the sale bar, toasts and page padding sit above it and respect the safe area. Mobile shows the Mansu wordmark, search, status, alerts and account when space allows; the page heading supplies context below.
- The top bar is translucent white with a pill-shaped search/command control. Header search opens and focuses the real Register search. Alerts come from **loaded** interrupted POS sales and the current catalogue state, not a fabricated notification stream. Demo/read-only/locked/synced states always use words. Profile offers actual workspace/help/logout actions; this shell does not create customer accounts or Woo admin functions. In the installed web app (no browser reload button) the header also shows a **Refresh app** button, including on phones.
- On monitors 1800px and wider the whole interface is zoomed (1.1× up to 1.8× at 3600px) so the layout stays in the 1600–2050px width it is tuned for.
- New page bodies: `src/Overview.jsx`, `src/Catalogue.jsx`, `src/Customers.jsx` and the existing task pages in `src/Pages.jsx`. Shared heading, buttons, notices, modal, table region and selling-mode switch live in `src/components.jsx`.

## Counter and operational surfaces

- **Retail POS:** search/scan, categories, stock filter, product options and cart stay one fast touchscreen flow. Search and the ink scan button are the largest targets (56px), because experienced cashiers type or scan faster than they browse; categories are pills; the sale panel reads like a paper ticket with a Bodoni total and a full-width pink **Prepare order** charge button that carries the amount. Keep the sale total and **Prepare order** in view at common desktop/tablet counter heights; at 820px and below the full-height cart opens from a fixed sale bar. Retail prices come from Woo/the isolated demo, not from private Wholesale defaults. Preserve cart idempotency, shared-parent stock limits, unknown stock handling, held carts and session recovery.
- **Wholesale:** only owner/manager; start with goods, enter final **all-in** negotiated prices (including any applicable tax), review and approve, then record full payment. Buyer name is optional. Quotes and receipts show an actual tax line only when WooCommerce returned a positive tax amount. Private per-option price defaults are not public retail prices; they require the existing identity/revision safeguards and separate trading permission. The selling-mode switch navigates to this real workflow; it is not an unguarded discount toggle.
- **Overview:** `GET /api/reports?days=1` and `?days=7` drive the actual POS totals, channel mix, daily chart and top goods; `/api/sales` supplies **loaded** unsettled and recent records. `src/catalog-insights.js` counts each known parent-managed stock pool only once. No website sale, historical POS-only In-store receipt or general customer profile is inferred. An incomplete/stale Woo catalogue is labelled and cannot produce an authoritative stock total. Demo values are clearly practice data.
- **Products/Categories/Inventory:** use the loaded Woo catalogue. Products are searchable and inspectable but not editable here; categories filter the real directory. Stock/option source and counts are legible. On tablets, the dense inventory table scrolls sideways with a hint; on phones semantic tables become labelled records. An incomplete/stale catalogue leaves stock units blank in exports; demo CSVs explicitly identify practice data.
- **Sales/Orders:** two contexts for the same **POS-only** ledger, with channel/status/search, detail, receipt, optional quote, payment, cancellation and reconciliation actions still connected to their guarded APIs. Counts of pending orders refer to loaded pages; website orders remain excluded. Customers shows only the existing owner/manager named Wholesale buyers, not invented phone/address/purchase profiles. There is no supplier API; do not ship a fake supplier directory.
- **Reports/Shifts/Staff/Audit/Settings/In-store:** preserve their actual APIs, signed refund charts, cash counts, role limits, audit trails, refresh and diagnostic actions. A synced catalogue never implies that live checkout is approved. Printed receipt dimensions and the offline safety notice remain functional, not decorative.

## States, accessibility and safety

Use native labelled controls, visible keyboard focus, semantic table headers, text status, proper `aria-pressed` for modes and view switches, alert semantics for errors, and focus-managed dialogs. Do not put navigation or account labels behind visible initials. Fields and key touch actions remain reachable at 320px; reduced-motion disables transitions. Device/browser status is not a stock guarantee. The service worker caches only the **public no-sales offline notice**; it never caches authenticated screens, orders or stock.

**The Contabo pilot remains read-only.** This design change neither enables trading nor changes Woo taxes, stock, REST order logic, POS write gates or payment permissions. There has been no supervised genuine Woo sale, Woo pending/paid side-effect acceptance, approved last-unit concurrency control, separate trading ledger backup or production approval. See `docs/LIVE-READONLY-REVIEW.md`, `docs/SHARED-WOO-STOCK.md` and `docs/LIVE-CASH-ROLLOUT.md` before any trading deployment. Do not test design by placing a live dummy order or toggling the retired POS-only stock route.

## Verification

Use an **isolated** `POS_MODE=demo` data directory. `npm test` covers API/gate and catalogue insight cases; `npm run lint`, `npm run build` and `npm run build:live` check source and demo-free live assets. `npm run test:browser` exercises the isolated production-built demo workflows, a read-only pilot fixture, responsive pages, the PWA notice and data-sourced workspace. `npm run test:a11y` checks desktop/phone pages and dialogs with axe. Test 1280×800, 768px tablet, 375px and 320px phones, grouped navigation, search/scan, named ledger records, stock ownership, report scope and checkout locks. These checks are **not** live Woo or hardware acceptance.
