# Design System Master File: MansuTRENDZGh POS

> **LOGIC:** When building a specific page, first check `design-system/mansutrendz-pos/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.
>
> **Authority:** this file is the approved visual direction. Root `DESIGN.md` documents how the
> code implements it and must carry the **same token names and values**. Change this file first,
> then `DESIGN.md`, in the same commit. Never add a token to the code that is not listed here.

---

**Project:** MansuTRENDZGh POS (retail + wholesale point of sale and back-office for one fashion shop in Ghana)
**Generated:** 2026-12-04 with UI UX Pro Max (`search.py --design-system`, density 7, motion 2, variance 3), then reviewed and rewritten against the brand assets and the 4 Dec 2026 UI audit
**Category:** Internal operations tool: counter POS + inventory/back-office
**Design Dials:** Variance 3/10 (minimal) | Motion 2/10 (subtle) | Density 7/10 (standard-dense)

---

## Direction

**Selected style: Swiss Commercial.** Minimalism & Swiss Style (generator's top match for this product in all three runs), tightened toward a data-dense operations tool, carrying the Mansu magenta as the single accent.

- A white, flat, grid-built workspace with 1px rules, one sans typeface, tabular figures and one brand colour used only where a decision is made.
- The brand is carried by the **Mansu magenta mark and the magenta primary action**, not by decoration.
- Premium comes from precision: aligned numbers, consistent controls, quiet surfaces, nothing that moves without a reason.

### Directions compared

| Direction | Source | Verdict |
|---|---|---|
| **Swiss Commercial** (minimal, flat, sans, single magenta accent) | Generator style match (Minimalism & Swiss) + logo colour | **Selected.** Best scan speed, table legibility and money hierarchy; brand survives through the mark and primary action. |
| Data-Dense Dashboard | `--domain style` top result | Adopted *inside* Swiss Commercial for back-office tables (density, sticky headers, 8–12px gaps) but not as the whole look: too cramped for a touch counter. |
| Dark kiosk (navy, red CTA, Rubik/Nunito Sans) | Generator's raw palette for "retail point of sale" | Rejected. Built for public kiosks/signage; dark full screens tire staff over a shift; red CTA reads as "danger"; red with black text conflicts with the brand. |
| Luxury fashion (black + gold, Cormorant/Montserrat serif) | Generator run "premium commercial POS" | Rejected. Serif money figures fail the readability goal (the owner chose a clean sans throughout); gold has no basis in the brand. |
| Boutique rosé (rose-tinted ground, Playfair + Inter, 20px radii) | The online shop's "Mansu Rosé" theme | Not copied. Right for shoppers browsing, wrong for staff operating: tinted ground lowers table contrast; display serif and soft 20px cards waste counter space. Its deep rosé hue is kept as the brand's text/hover colour. |
| Industrial slate + green / antique serif | Generator run "inventory back-office" | Rejected. Green primary collides with "paid/in stock" status green; the scholarly serif has no brand basis. |

### Brand evidence used

- **Logo / app icon** (`public/icons/mansu-512.png`, `public/favicon.svg`): white geometric "M" with a dot, on magenta `#DC147E`. Manifest `theme_color` `#DC147E`.
- **Online store** (WordPress theme "Mansu Rosé"): accent `#BE185D`, ground `#FDF2F8`, Playfair Display + Inter, 20px radius.
- **Kept:** magenta `#DC147E` as the brand accent; a deep rosé (`#B31365`, the POS's existing equivalent of the shop's `#BE185D`) for pink text and pressed states; the "M + dot" mark.
- **Not kept:** rose-tinted page ground, display serif, gold, large soft radii.

---

## Global Rules

### Color Palette

Light theme only. The POS runs in a lit shop on a counter PC; a dark theme is out of scope until there is a real need.

| Role | Name | Hex | CSS Variable | Use |
|------|------|-----|--------------|-----|
| Primary / brand | Mansu Magenta | `#DC147E` | `--brand` | Primary button fill, charge button, active-nav marker, brand mark, chart highlight. White text on it = 4.72:1. |
| On primary | White | `#FFFFFF` | `--on-brand` | Text/icons on magenta. |
| Primary pressed / pink text | Deep Rosé | `#B31365` | `--brand-ink` | Hover/pressed primary; any pink text on white (6.57:1). |
| Brand tint | Rosé Wash | `#FCE9F3` | `--brand-soft` | Selected row, active nav item background, selected chip. |
| Page ground | Counter Paper | `#F7F5F6` | `--canvas` | App background behind surfaces. |
| Surface | White | `#FFFFFF` | `--surface` | Panels, tables, dialogs, inputs. |
| Sunken surface | Ledger Grey | `#F1EEF0` | `--surface-sunken` | Table header row, toolbar strips, read-only fields, row hover. |
| Text | Ink | `#1C1A1C` | `--ink` | Body text, figures, headings (17.3:1). |
| Secondary text | Ink Soft | `#4A454A` | `--ink-2` | Secondary labels, table body secondary cells (9.4:1). |
| Meta text / placeholder | Muted | `#6B656B` | `--muted` | Meta lines, hints, placeholders, table headers (5.7:1). Nothing lighter is ever used for text. |
| Control border | Control Line | `#8C858A` | `--line-control` | Input/select/checkbox borders, secondary-button border (3.6:1, meets 1.4.11). |
| Divider | Hairline | `#E7E2E5` | `--line` | Table row rules, panel borders, section dividers (decorative only). |
| Strong divider | Hairline Strong | `#D3CCD0` | `--line-strong` | Panel outer border where two surfaces meet on canvas. |
| Success | Paid Green | `#1F6B47` / bg `#E9F4EE` | `--success` / `--success-soft` | Paid, in stock, completed, positive variance. |
| Warning | Ledger Amber | `#8A5A12` / bg `#FDF3E1` | `--warning` / `--warning-soft` | Low stock, awaiting payment, stale data, needs review. |
| Danger | Void Red | `#B42335` / bg `#FCEBED` | `--danger` / `--danger-soft` | Out of stock, failed, cancelled, refunds, negative variance, destructive actions. |
| Focus ring | Ink | `#1C1A1C` | `--focus` | 2px ring with 2px white offset on every focusable element. |
| Scrim | Ink 48% | `rgba(28,26,28,.48)` | `--scrim` | Dialog/drawer backdrop. No blur. |

**Colour rules**

- **The One Magenta Rule.** Magenta marks *the* decision on a screen (primary action, charge button, active nav). Never on body figures, KPI numbers, headings or decoration. Budget: under 10% of any screen.
- **Status colours mean status.** Green, amber and red appear only for the named states above, always with a text label and an icon/dot, never colour alone.
- **Numbers are ink.** Money and counts are `--ink`; a figure turns `--danger` only when negative or failed, `--warning` only when it needs attention.

### Typography

- **Typeface:** **Manrope** (self-hosted via `@fontsource/manrope`, weights 400/500/600/700), fallback `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. One family for everything, including figures and page titles.
- **Why Manrope:** geometric-grotesque shapes that echo the logo's geometric "M"; open counters that hold up at 12–13px on a counter screen; ships `tnum` (tabular figures), which the currently shipped DM Sans does not; already a project dependency.
- **Figures:** every amount, quantity, SKU count, date column and stock number uses `font-variant-numeric: tabular-nums` (`--num`). Amounts show `GH₵` + two decimals + thousands separators.
- **No serif, no monospace in UI**, except SKU/barcode values may use the same family with `tnum` (no separate mono font).
- **No uppercase letter-spaced eyebrow labels.** Context comes from the breadcrumb and the page title.

| Token | Size / line-height | Weight | Use |
|---|---|---|---|
| `--text-figure-xl` | 36px / 1.1 | 700 | Change due, amount due in payment dialog |
| `--text-figure-lg` | 28px / 1.15 | 700 | Cart total, KPI value (max 4 per screen) |
| `--text-page` | 24px / 1.25 | 700 | Page title (h1). 20px under 640px |
| `--text-section` | 18px / 1.35 | 600 | Section/panel title (h2) |
| `--text-title` | 16px / 1.4 | 600 | Card/dialog subsection, product name in detail |
| `--text-body` | 14px / 1.5 | 400–500 | Default body, form values, cart lines |
| `--text-table` | 13px / 1.45 | 400–500 | Table cells, dense lists |
| `--text-label` | 12px / 1.4 | 600 | Form labels (13px), table headers, badges, captions. **12px is the floor**: nothing smaller anywhere |

Line length for prose (help, notices): max 72ch.

### Spacing Variables

*Density 7/10: 4px base, standard-dense.*

| Token | Value | Usage |
|-------|-------|-------|
| `--space-1` | `4px` | Icon-to-text in badges, tight stacks |
| `--space-2` | `8px` | Gap between related controls, table cell vertical padding (dense) |
| `--space-3` | `12px` | Table cell horizontal padding, form label-to-field gap + hint |
| `--space-4` | `16px` | Panel padding (dense), gap between form fields, page padding on phones |
| `--space-5` | `20px` | Panel padding (standard) |
| `--space-6` | `24px` | Page padding on desktop, gap between page sections |
| `--space-8` | `32px` | Gap between major regions |
| `--space-10` | `40px` | Empty-state padding |
| `--space-12` | `48px` | Large empty areas only |

**The Rhythm Rule.** Every margin, padding and gap is one of these tokens. No 7px, 11px, 14px, 18px, 27px.

### Radius

| Token | Value | Use |
|---|---|---|
| `--radius-sm` | `4px` | Checkboxes, small badges, thumbnails |
| `--radius-md` | `6px` | Buttons, inputs, selects, chips, segmented controls |
| `--radius-lg` | `8px` | Panels, tables, cards, dialogs, sheets |
| `--radius-full` | `999px` | Status badges and count pills only |

No other radii. A coloured border is never combined with a rounded corner on one side.

### Shadow Depths

Flat by default. Depth comes from the canvas/surface step and 1px lines.

| Level | Value | Usage |
|-------|-------|-------|
| `--shadow-popover` | `0 4px 12px rgba(28,26,28,.10)` | Menus, popovers, toasts, command palette |
| `--shadow-overlay` | `0 16px 40px rgba(28,26,28,.18)` | Dialogs, drawers, bottom sheets |

No shadows on cards, panels, buttons or table rows, at rest or on hover.

### Control Sizes

| Token | Value | Use |
|---|---|---|
| `--control-sm` | `32px` | Table row actions on desktop only (`pointer: fine`) |
| `--control-md` | `40px` | Default buttons, inputs, selects in back-office screens on a fine pointer |
| `--control-lg` | `48px` | **Default on counter surfaces** (register, payment, wholesale, receipt, shifts) at every width, and all controls when `pointer: coarse` |
| `--control-xl` | `56px` | Charge button, payment confirm |

Minimum hit area 44×44px on touch (`@media (pointer: coarse)` upgrades sm/md to 44/48). WCAG 2.2 target size 24×24px is the absolute floor everywhere.

### Motion

| Token | Value | Use |
|---|---|---|
| `--ease` | `cubic-bezier(.2,0,0,1)` | All transitions |
| `--dur-press` | `100ms` | Button press, toggle, checkbox |
| `--dur-state` | `150ms` | Hover colour, row highlight, focus |
| `--dur-enter` | `180ms` | Dialog/sheet/popover/toast in (opacity + 8px translate) |
| `--dur-exit` | `120ms` | Out (exits are faster than entries) |

Motion confirms a state change and nothing else: added to cart (line highlight fade), toast in/out, dialog in/out. **No** page entrance, card stagger, scroll reveal, hover lift, scale, parallax, backdrop blur or spinning decoration. Animate only `opacity` and `transform`. `prefers-reduced-motion: reduce` removes translate and keeps a ≤100ms opacity change so state is still visible.

---

## Component Specs

**Component character: calm and roomy.** Generous, touch-first spacing on counter surfaces (48px controls, 24px panel padding, 12px+ gaps between targets); outlines for everything except the one decision; nothing moves except to confirm a state.

Class names follow the application's existing component layer (`src/components.jsx`).

### Buttons: hierarchy

| Level | Class | Look | When |
|---|---|---|---|
| 1. Charge | `.button.primary.charge` | Magenta fill, white 18px/700 label left, tabular amount right, `--control-xl` | Only the register/wholesale "Take payment GH₵X" and the payment confirm. One per screen. |
| 2. Primary | `.button.primary` | Magenta fill, white 14px/600 | The single main action of a view region (Add product, Open shift, Record payment). Max one per region. |
| 3. Secondary | `.button.secondary` | White, 1px `--line-control`, ink 14px/600 | Other actions (Export, Refresh, Details, Receipt). |
| 4. Quiet | `.button.quiet` | No border/background, `--ink-2`; hover `--surface-sunken` | Toolbar and row tertiary actions (Add note, Hold, Clear filters). |
| 5. Danger | `.button.danger` | White, 1px `--danger`, danger text; **filled** `--danger` only inside a confirmation dialog | Cancel order, Remove, Write off, Void. |
| Icon | `.icon-button` | Square `--control-md`/`lg`, quiet style, always `aria-label` + tooltip | Close, overflow menu, collapse. |

```css
.button {
  display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2);
  height: var(--control-md); padding: 0 var(--space-4);
  border-radius: var(--radius-md); border: 1px solid transparent;
  font: 600 14px/1 Manrope, system-ui, sans-serif;
  cursor: pointer;
  transition: background-color var(--dur-state) var(--ease), border-color var(--dur-state) var(--ease);
}
.button.primary { background: var(--brand); color: var(--on-brand); }
.button.primary:hover { background: var(--brand-ink); }
.button.secondary { background: var(--surface); color: var(--ink); border-color: var(--line-control); }
.button.secondary:hover { background: var(--surface-sunken); }
.button.quiet { background: transparent; color: var(--ink-2); }
.button.quiet:hover { background: var(--surface-sunken); color: var(--ink); }
.button.danger { background: var(--surface); color: var(--danger); border-color: var(--danger); }
.button.small { height: var(--control-sm); padding: 0 var(--space-3); font-size: 13px; }
.button.charge { height: var(--control-xl); justify-content: space-between; font-size: 18px; font-weight: 700; font-variant-numeric: tabular-nums; }
.button:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.button:disabled { background: var(--surface-sunken); color: var(--muted); border-color: var(--line); cursor: not-allowed; }
@media (pointer: coarse) { .button { height: var(--control-lg); } .button.small { height: 44px; } }
```

A disabled primary action always shows its reason on one line directly beneath it.

### Panels (cards)

```css
.panel { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-lg); }
.panel-header { padding: var(--space-5) var(--space-6); border-bottom: 1px solid var(--line); }
.panel-body { padding: var(--space-6); }
```

A panel exists only to group a set of controls or a table. Never a panel inside a panel; never a panel around a single number. No hover lift, no shadow, no coloured top/side stripe.

### Tables

```css
.table { width: 100%; border-collapse: collapse; font-size: 13px; }
.table th { position: sticky; top: 0; height: 40px; padding: 0 var(--space-3);
  background: var(--surface-sunken); color: var(--muted); font: 600 12px/1.4 Manrope, sans-serif;
  text-align: left; border-bottom: 1px solid var(--line-strong); }
.table td { height: 48px; padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--line); color: var(--ink); }
.table .num { text-align: right; font-variant-numeric: tabular-nums; }
.table tr:hover td { background: var(--surface-sunken); }
.table tr[aria-selected="true"] td { background: var(--brand-soft); }
```

- Headers sentence case, 12px, never uppercase-tracked.
- Amounts, quantities and stock right-aligned, tabular; currency column header says "Amount (GH₵)" so cells may drop repeated currency where space is tight.
- First column is the record's name (product + thumbnail 32px, or reference); it links to detail. The whole row is clickable when it has a detail view.
- One row-action pattern: at most one visible small secondary button + an overflow menu (`⋯`) for the rest. Until an accessible menu component exists, the interim pattern is: one secondary button for the row's state action (Receipt, Record payment, Reconcile), quiet text buttons for viewing (Details, View quote), and a danger icon button for cancel, which always asks first in an in-app confirm dialog. A row shows one secondary button, except that an owner reviewing a sale in live mode also sees Accept Woo version beside Reconcile.
- SKUs are shown in full (wrap) or middle-truncated with the end visible and a copy action; never end-truncated.
- Status column uses the status badge.
- Sort: header button with arrow icon, `aria-sort`. Filters live in a toolbar above the table: search (flex), then selects, then the count ("28 items").
- Tablet (641–1080px): the table region scrolls horizontally inside its panel, first column sticky, with a right-edge fade showing more columns exist.
- Phone (≤640px): rows become stacked records: name + status on line 1, two key figures on line 2, row action on the right. Labels come from the header.
- Empty, loading (skeleton rows, not a spinner) and error states replace the body, not the toolbar.

### Forms

```css
.field { display: grid; gap: var(--space-2); }
.field label { font: 600 13px/1.4 Manrope, sans-serif; color: var(--ink); }
.input, .select { height: var(--control-md); padding: 0 var(--space-3);
  background: var(--surface); border: 1px solid var(--line-control); border-radius: var(--radius-md);
  font: 400 14px/1.4 Manrope, sans-serif; color: var(--ink); }
.input::placeholder { color: var(--muted); }
.input:focus-visible, .select:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; border-color: var(--ink); }
.field-hint { font-size: 12px; color: var(--muted); }
.field-error { font-size: 12px; color: var(--danger); display: flex; gap: var(--space-1); }
.input[aria-invalid="true"] { border-color: var(--danger); }
@media (pointer: coarse) { .input, .select { height: var(--control-lg); font-size: 16px; } }
```

- Label always visible above the field; placeholders show an example, never the label and never a value that looks entered.
- Hint below the field; error replaces the hint, in danger colour with an icon, tied by `aria-describedby`.
- Money inputs: right-aligned, tabular, `inputmode="decimal"`, GH₵ prefix inside the field.
- Required fields marked "Required" in the label; optional ones are the default.
- Native `<select>` styled to the same height/border; chips (40px, 48px on counter surfaces and touch; 8px apart; selected = Rosé Wash fill with a `--brand-ink` border and text) for ≤5 mutually exclusive filters or horizontally scrolling categories.
- Enter submits the form when it is valid. Validation runs on blur and on submit, not on every keystroke.
- Password fields carry a 40px reveal button inside the right edge of the field (eye icon, `aria-label` "Show" / "Hide", `aria-pressed`, `aria-controls` the input). It never submits and never changes `autocomplete`.

### Section tabs

A page with two to four views of the same data (Stock levels / Stock count / Movement history) uses one row of underlined tabs directly above its panel: 40px (48px on touch and phones), 14px/600 sentence case (13px on phones), `--muted` text, `--ink` when selected with a 2px `--brand-ink` underline, a 1px `--line` rule under the row, optional 16px icon (hidden on phones). Never pills or filled black tabs. `role="tablist"` / `tab` / `tabpanel`, roving `tabindex`, Arrow keys, Home and End move between tabs. Tabs scroll sideways rather than wrap when they do not fit. Mutually exclusive *filters* are chips, not tabs.

### Status badge

Pill (`--radius-full`), 24px tall, 12px/600, soft background + strong text of the state colour, leading 6px dot. Text always states the status ("Paid", "Awaiting payment", "Low stock · 3 left").

### Notices

One quiet one-line status strip (`--surface-sunken`, ink-2 text, info icon) for standing facts (demo mode, read-only). Amber/red notices only for abnormal states, placed next to what they affect, with an action. No coloured side stripe. Never more than one notice stacked above page content.

### Modals / dialogs / sheets

```css
.modal-backdrop { background: var(--scrim); }
.modal { background: var(--surface); border-radius: var(--radius-lg); box-shadow: var(--shadow-overlay);
  width: min(560px, calc(100vw - 32px)); }
.modal-header { padding: var(--space-5) var(--space-6); border-bottom: 1px solid var(--line); }
.modal-body { padding: var(--space-6); }
.modal-footer { padding: var(--space-4) var(--space-6); border-top: 1px solid var(--line);
  display: flex; justify-content: flex-end; gap: var(--space-2); }
```

- Modal stack: Escape closes only the topmost; focus is trapped and returns to the trigger; background content is `inert`.
- Primary action on the right of the footer; Enter triggers it when valid.
- In-app confirmation dialogs only; never `window.confirm`.
- Phone (≤640px): dialogs become full-width bottom sheets with the footer pinned.

### Toast

Bottom-centre on desktop, above any bottom bar on phones; ink background, white 14px text, optional single "Undo" action; 4s, paused on hover/focus; `role="status"`.

---

## Layout Rules

### App shell

- **Sidebar** (≥1081px): 240px, `--surface`, right border `--line`. Collapsible to a 64px icon rail (labels in tooltips), remembered per device. Items 40px tall, 14px/500, icon 18px; active item `--brand-soft` background, `--brand-ink` text, 3px magenta marker on the left edge (the only stripe in the system). Groups (Sell, Catalogue, Operations, Admin) collapsible, group label 12px/600 `--muted`, sentence case. **Items are filtered by role**: a cashier sees Sell, Sales, Drawer, Returns, Help.
- **Top bar**: 56px, `--surface`, bottom border. Left: breadcrumb (page context). Right: command search (Ctrl K), connection/status chip, alerts, account. On the register the top bar drops product search (the register has its own) and the app-reload control.
- **Sidebar contents, top to bottom**: brand row (magenta "M" mark + wordmark, collapse toggle; a close button instead in the drawer), store row (opens Settings & connection), a quiet secondary "New sale / Open register" button (not magenta: the page's own primary action keeps the one magenta), the grouped directory, then Help & shortcuts and the account button. In the icon rail, group labels become hairline dividers and every item shows its name as a tooltip.
- **Alerts and account** open as popovers (`--surface`, `--line` border, `--radius-lg`, `--shadow-popover`); Escape or an outside click closes them and Escape returns focus to the trigger. "Refresh app" lives in the account menu, a deliberate second click away, because a reload clears an unsaved cart.
- **Standing facts** (demo mode, read-only) show in one quiet strip under the top bar (see Notices).
- **Content**: `--canvas` ground, page padding `--space-6` (desktop) / `--space-4` (phone). Tables and the register use the full width; forms and settings cap at 760px.
- **Page header**: h1 + one-line description (optional) on the left, page actions on the right, on one row; no eyebrow, no hero banner.
- Every page has its own URL so Back, refresh and bookmarks work.

### Register (counter)

- Two columns: catalogue (flex) + cart (380px; 420px ≥1600px). Cart is full height with the total and charge button pinned at the bottom.
- Above the catalogue: one row = search (flex, 48px) + scan button (F2) + view toggle + refresh. Category chips on the next row, scrolling horizontally, with "In stock only", the shift chip and the selling-mode switch at its end. No visible page title row (breadcrumb shows "Point of sale"; the h1 is visually hidden).
- Product grid: `repeat(auto-fill, minmax(156px, 1fr))` (four columns at 1366, three at 1280), 3:4 portrait photos (the shop's own photo shape, 960×1280) with `object-fit: cover` anchored to the top so heads and hems stay in frame; square shop photos lose only their sides, name 14px/600 (2 lines max), price 14px/700 tabular, stock caption 12px. At 1366×768 one full row and most of the second are visible when no notice strip is shown; whole garments matter more than one extra row. List view: 56px rows.
- Cart header: "Current sale" + item count, and the "Held sales" button (with count) at its right. On phones under 380px the button shows only its icon and count; the label stays for screen readers.
- Cart line: name and line total on the first row; option and unit price below; quantity stepper (48px targets) and a separate visible remove icon button. No overflow menu or swipe: one remove action is not worth hiding. There is no Undo toast yet; Clear sale and Discard held sale ask first in an in-app confirm dialog.
- Cart tools: Note, Customer, Hold, Clear as one row of quiet buttons. Customer (owner decision, 5 Dec 2026) opens an inline "Customer (optional)" group under the tools with Name and Phone (`type="tel"`, placeholder "024 123 4567"), 40px fields (48px on phones), 12px/600 labels above, an inline `--danger` error under a field that does not validate, and a 12px muted line saying where the details are saved. Blank is always valid; the button then reads "Edit customer". Hold keeps them with the held sale; Clear and a prepared order empty them. Not shown on the offline till.
- Wholesale quote: Buyer name and Buyer phone, both optional, side by side under the agreed lines (one column at 640px and below); the review step repeats both, "Not provided" when blank.
- The amount due is shown once, large (`--text-figure-lg`), at every viewport height. A disabled charge or payment button carries its one-line reason beneath or beside it.
- Option picker: no option is preselected unless exactly one can be sold; the primary reads "Choose a size" until a choice is made. Sizes are ordered XXXS→5XL, then numerically.
- Payment: amount due on one row (label left, figure right); method buttons Cash, MoMo, Bank transfer and Card in one row of four 56px buttons (icon over label, the selected border alone marks the choice), and a 2×2 grid of 48px icon-beside-label buttons at 640px and below; **Cash stays preselected**, an accepted exception to the no-preselection rule, because it is the counter's most common method. MoMo, Bank transfer and Card show one reference field marked "(optional)" instead of the cash fields. Cash received is a 56px right-aligned field with a GH₵ prefix and up to four quick-cash amounts; change due (or "Short by") is announced live; Enter pays when the payment is valid.

### Receipt (5 Dec 2026)

Printed on 58/80 mm thermal paper (and A4), so it is the one surface with no tints, greys or fills: everything prints in ink (print forces pure black) and hierarchy comes from size, weight and capitals. Sizes are in em of the paper's base size. Thermal text fills the paper edge to edge, like the shop's previous till (owner request, 5 Dec 2026): 80 mm prints 76 mm wide at a 13.5px base, 58 mm prints 54 mm wide at 10px, with 1mm padding and a 2mm page margin; the on-screen preview uses the same base size at the same width. A4 stays 13px. Order, top to bottom:
- Warning banners (demo, synthetic test, offline till) in a 1.5px solid box, bold capitals. Wording never changes.
- Business name 1.75em/800 with wide tracking (no subtitle under it), then centred at 0.95em: address lines (`POS_BUSINESS_ADDRESS`, lines split on `|`), "Tax No.: …", every phone (`POS_BUSINESS_PHONE`, split on `/`) on one line joined by " / ", and the email (`POS_BUSINESS_EMAIL`).
- Solid rule; label/value rows (Receipt in bold, Date with the year, Cashier; "Order No." only when the receipt number does not already carry the Woo order number; wholesale adds Sale type and Agreed prices).
- Dashed rule; CUSTOMER (BUYER on wholesale) block when entered: name 1.1em/700, phone grouped for reading ("024 123 4567").
- Dashed rule; "ITEMS · n" label, where n counts product lines (as the previous till did), then each line: name 600 across the full width, the option under it, then "qty × unit" left and the line amount bold right; dotted rule between lines.
- Subtotal and tax only when the sale has tax; then TOTAL as the one large figure (1.6em/800) between two solid rules; Payment in bold, then reference, or Cash received and Change (bold).
- No thank-you or tagline lines (owner, 5 Dec 2026). A solid rule and the payment note follow only where the mode has one (live, offline till, test), plus the footer text for shops on the platform. Last, a full-width Code 128 barcode of the receipt number (3.6em tall) with the number under it.

### Dashboard patterns

- Overview leads with **"Needs attention"**: a list of actionable items (unpaid orders, low-stock items, open shift, recovery queue), each with a count and a direct action.
- KPI strip: at most 4 figures in one row, plain (label 12px `--muted` above a `--text-figure-lg` ink figure, comparison line below). Each figure links to its source list. No figure without a destination.
- Charts: single-hue bars in `--ink-2` with the current period in `--brand`; gridlines `--line`; values readable in an adjacent table ("View daily totals"); tooltips on hover/focus; no pie charts for more than 3 parts.
- Never: hero banners, motivational copy, decorative illustrations, icon tiles above headings.

### Navigation (phone)

- ≤1080px: sidebar becomes a focus-trapped drawer from a menu button.
- ≤640px: bottom tab bar, 64px with safe-area inset, max 5 items (role-dependent; cashier: Sell, Sales, Drawer, Returns, More), icon 22px + 12px/600 label, active item `--brand-ink`.
- Content and toasts are padded by the bar height (+ the sale bar on the register) so nothing is covered.

### Sign-in (boot, sign in, set password)

- One centred 400px column on `--canvas`: the sidebar's brand row (32px magenta mark, wordmark 14px/700, "Retail POS" 12px muted), one white panel (`--line` border, `--radius-lg`, 32px padding, 24px with 20px sides on phones), then an optional 12px muted footnote with a 14px icon.
- Panel: h1 28px/700 sentence case, a 14px muted lead, notices, 48px fields with labels above, one full-width magenta primary. Secondary (Install app) and quiet (Sign out) follow it full width.
- No marketing panel, editorial headline, eyebrow, serif, black button or entrance animation. Phones top-align the column instead of centring it.
- The boot screen is the same frame with a spinner (or an error notice with Try again) in the panel; its h1 is visually hidden.

---

## Responsive Rules

| Breakpoint | Width | Changes |
|---|---|---|
| Phone | ≤640px | Bottom tab bar; tables → stacked records; dialogs → bottom sheets; page padding 16px; page title 20px; register cart → full-screen sheet opened from a sale bar (magenta, total + "View sale") |
| Tablet | 641–1080px | Drawer navigation; tables scroll inside their panel with sticky first column; register cart stays docked as the second column down to 821px, and becomes a sheet from a sale bar (same component, same colour as phone) at ≤820px |
| Counter / laptop | 1081–1599px | Full shell; register two-column; primary design target **1366×768** |
| Large | ≥1600px | Wider cart (420px); content does not scale fonts up; extra width goes to more grid columns/table space |

- Test at 375, 390, 820, 1024, 1366×768 and 1920×1080. No horizontal page scroll at any width ≥320px.
- `pointer: coarse` upgrades control heights regardless of width (the counter PC is a touchscreen).
- Text zoom to 200% must not clip controls or hide the charge button.

---

## Accessibility Requirements

- WCAG 2.2 AA throughout: text ≥4.5:1 (all text tokens above comply), UI component boundaries and focus indicators ≥3:1.
- Text never below 12px; body 14px; inputs 16px on touch devices (prevents mobile zoom).
- Visible focus on every interactive element: 2px `--focus` ring, 2px offset; never removed.
- Targets ≥24×24px everywhere, ≥44×44px on touch.
- Status by text + icon/dot, never colour alone.
- Every icon-only button has an `aria-label` and tooltip. Decorative icons `aria-hidden`.
- Keyboard: full sale possible without a mouse (`/` search, scanner input, Enter to add/confirm, Escape closes the top dialog only, focus returns to search after a sale). Advertised shortcuts must work.
- Dialogs: focus trapped, background `inert`, focus returned on close.
- Live regions: cart total changes, change due, short-tender message and toasts are announced (`aria-live="polite"`).
- Forms: labels, `aria-invalid`, errors linked with `aria-describedby`.
- Respect `prefers-reduced-motion` (see Motion).
- Language `en-GH`; currency format `GH₵1,234.50`; dates include the year on receipts and exports.

---

## Style Guidelines

**Style:** Minimalism & Swiss Style (Swiss Commercial variant)

**Keywords:** Clean, functional, grid-based, high contrast, single accent, tabular, flat, precise

**Best For:** Enterprise apps, operational dashboards, professional tools, point of sale

**Key Effects:** 150ms colour transitions on hover/focus; no lifts, no glows; clear type hierarchy; fast first paint (self-hosted font, one family)

### Page Pattern

**Pattern Name:** App Shell (Sidebar + Filterable Data Table + Detail Panel)

- **Strategy:** Internal application workflow: optimise for scan speed, keyboard and scanner input, and data density, not marketing.
- **CTA Placement:** Page header right (page actions) and table toolbar; the register's charge button pinned at the bottom of the cart.
- **Section Order:** Sidebar / Top bar > Page header > Filter & search toolbar > (optional) KPI strip ≤4 > Primary table or workspace > Detail panel / dialog

---

## Anti-Patterns (Do NOT Use)

- ❌ Uppercase letter-spaced eyebrow labels above titles
- ❌ Hero banners, motivational copy ("Everything in its place."), decorative illustrations
- ❌ Stat-tile walls; tiles that frame one number without a destination
- ❌ Serif or display faces anywhere, including money
- ❌ Magenta on numbers, headings or decoration
- ❌ Coloured side or top stripes on cards, notices or dialogs
- ❌ Cards inside cards
- ❌ Text below 12px; uppercase table headers
- ❌ Entrance animations, staggered reveals, hover lifts, scale-on-hover, backdrop blur
- ❌ Native `window.confirm` / `alert`
- ❌ Placeholder used as a label, or a placeholder that looks like an entered value
- ❌ Pre-selected options that change what is sold (size, quantity, payment method)
- ❌ Disabled buttons without a visible reason
- ❌ More than one notice/banner stacked above content
- ❌ Emojis as icons (use Lucide, already in the project)
- ❌ Tokens, colours or radii not listed in this file

---

## Pre-Delivery Checklist

- [ ] Only tokens from this file; DESIGN.md frontmatter matches
- [ ] One magenta primary action per region; numbers in ink
- [ ] Manrope only; all figures `tabular-nums`; nothing under 12px
- [ ] Tables: sentence-case 12px headers, right-aligned numbers, full SKUs, one row-action pattern, phone record layout
- [ ] Forms: visible labels, hint/error under the field, Enter submits
- [ ] Focus ring visible on every control; keyboard path works end to end
- [ ] Targets ≥44px on touch, ≥24px everywhere
- [ ] `prefers-reduced-motion` respected; no entrance/stagger animation
- [ ] Tested at 390, 820, 1366×768, 1920; no horizontal page scroll; nothing hidden behind bottom bars
- [ ] Status shown by text + icon, not colour alone
- [ ] No content hidden behind fixed bars; toasts clear of bottom bars
