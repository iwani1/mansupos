# Page override: Stock control

> Applies to the `stockControl` page (`src/StockControl.jsx`). Everything not listed here follows MASTER.md. Styling: `src/records.css` (root class `records-page ds`) plus the design-system section at the end of `src/stock-control.css`. The legacy rules at the top of that file still serve Purchasing and Returns, which share `.stock-tabs`.

## Structure

1. Page header: title, one-line description, Export CSV and Refresh (secondary).
2. Warning notices only for abnormal states (view only, stale stock, incomplete catalogue). The demo explanation is a standing fact: it goes in the levels footer, not a notice. The old "website → WooCommerce ← POS" diagram is removed; the description says the same.
3. KPI strip (same component as Inventory): Units on hand, Stock value (retail) in ink (never magenta), Low or out of stock (detail line in warning colour when non-zero), Not tracked. Each figure is a button: Low or out → Needs reorder filter, Not tracked → Not tracked filter, the others → All stock; all switch to the Stock levels tab. Figures drop to 18px on phones so money fits two columns.
4. Section tabs (MASTER.md "Section tabs"): Stock levels, Stock count, Movement history.
5. One flat panel (the tabpanel): toolbar (search, status select, category select, line count; not on History) → tab content → footer.

The status filter stays a select: it has seven options, more than the chip limit.

## Stock levels

| Column | Content |
|---|---|
| Product group row | 32px thumbnail, name 14px/600, category · N options 12px muted; quiet "Edit product" button on the right |
| Option | Plain 13px/600 text, indented to the product name (no pill) |
| SKU | Full SKU, wrapped, 12px `--ink-2`, min 180px; "Duplicate SKU" in danger |
| Price | Right-aligned, tabular, `--ink-2` |
| In stock | Right-aligned 16px/700 sans; warning when low, danger when out, muted when untracked |
| Status | Status badge, with "About N days left" below when known |
| POS sold · 30 d | Right-aligned, tabular |
| Actions | Receive (secondary, icon) or Start tracking; then quiet Remove, Count, Price (owners, live), History |

Rows are 48px. Rows have no detail view, so they are not clickable. The table scrolls from 1000px inside the panel on tablets with a scroll hint.

## Stock count

Panel heading "Count the shelves" with the counted/different count on the right. Counted inputs are 40px (48px on phones), right-aligned, tabular. A changed row is tinted `--warning-soft`; the difference is green when positive, red when negative. Footer: note, Clear, Save count (primary). Saving asks in a `ConfirmDialog` ("Keep counting" / "Save count") instead of `window.confirm`.

## Movement history

Panel heading with Refresh. Columns When, Product (name + option · SKU), Change (badge + note), Qty, Stock after (`before → after`), By. The per-line history dialog uses the same table, 920px wide, with Close as a secondary button.

## Dialogs

- Adjust stock: segmented Receive / Remove / Set switch (selected = Rosé Wash with a `--brand-ink` ring), the help line, a Now → After preview (28px figures, lucide arrow, After in danger at zero or below), quantity and reason side by side (stacked on phones), Note (optional by default, so not marked). Primary "Add 4" / "Remove 2" / "Set to 7".
- Change retail price: label/value facts (current price, SKU), GH₵ money fields for regular and sale price with hints, Note.

## Phone (≤640px)

Levels become a list of 64px rows (40×48 thumbnail, name clamped to two lines, option · SKU, quantity + badge); a tap opens the action sheet (bottom sheet `.modal.ds`) with In stock / Price / Status facts and full-width actions. Count and history rows stack as records. Tabs drop their icons and must fit 390px.
