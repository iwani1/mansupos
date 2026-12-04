# Page override: Inventory

> Applies to the `inventory` page (`src/Pages.jsx` → `Inventory`). Everything not listed here follows MASTER.md. Styling: `src/records.css` (root class `records-page ds`, same layer as Sales).

## Structure

1. Page header: title, one-line description, Refresh catalogue (secondary).
2. KPI strip: four plain figures in one bordered row (Products, Tracked stock, Low-stock records, Missing SKUs). Label 12px muted, figure 28px/700 tabular, one detail line. Each figure is a button that opens its list (Low-stock → Low stock filter, Missing SKUs → Missing SKU filter, the others → All stock). The detail line turns warning colour when low stock or missing SKUs exist. Two by two below 1080px.
3. Warning notices only for abnormal catalogue states (cached, unverified, incomplete, unsupported, private prices unavailable). The private-wholesale explanation is a standing fact and lives in the table footer, not in a notice.
4. One flat panel: toolbar → (tablet) scroll hint → table → footer.

## Toolbar

Search (flex) → filter chips (All stock, Low stock, No physical stock, Missing SKU, each with its count; selected = Rosé Wash) → record count. Chips replace the old select because there are four mutually exclusive filters. On phones the chips scroll sideways on their own row.

## Table

| Column | Content |
|---|---|
| Product | 32px thumbnail, name 14px/600, category 12px muted |
| Option | Option label as plain text (no badge) |
| SKU | Full SKU, wrapped, 12px `--ink-2`; never end-truncated. "Missing SKU" in warning colour; "Duplicate SKU" in danger |
| Retail price | Right-aligned, tabular, `--ink-2` |
| Private wholesale | Owners and managers only. Value right-aligned; owners get a "Set / Edit private price" text link below |
| Available | Right-aligned 16px/700; warning colour when low, danger when out; "Shared across options" caption |
| Status | Status badge |

Rows are 56px (two-line product cell). Rows have no detail view, so they are not clickable.

## Private wholesale price dialog

Facts as a two-column label/value list (retail price, product/option SKU). The price input is a 48px right-aligned money field with a GH₵ prefix and no placeholder; the example and the visibility rules sit in the hint below. "Remove default" is a danger outline button on the left and confirms in a `ConfirmDialog` ("Keep default" / "Remove default") instead of `window.confirm`.

## Responsive

- 641–1080px: scroll hint above the table; the table scrolls from 960px with the Product column sticky.
- ≤640px: one compact record per option. Line 1 product + status; line 2 option + SKU; line 3 available + retail price with inline labels; line 4 private wholesale with its link (44px target).
