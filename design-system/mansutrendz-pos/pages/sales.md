# Page override: Sales history and Orders

> Applies to the `sales` and `orders` views (`src/Pages.jsx` → `Sales`). Everything not listed here follows MASTER.md. Styling: `src/records.css` (the reusable records layer; root class `records-page ds`).

## Structure

1. Page header: title, one-line description, Refresh (secondary).
2. Orders only: one summary line above the table with an icon, the unsettled count ("N unsettled POS orders") and what to do. Neutral when the count is 0; warning tint with a full border when it is not. No side stripe, no badge.
3. One flat panel: toolbar → table → footer. No heading inside the panel (a visually hidden h2 keeps the outline), no eyebrow, no "N shown" caption.

## Toolbar

Search (flex, 40px; 48px on phones and touch) → status select → channel select → count ("6 sales", muted, right). On phones: search on its own row, the two selects share the next row, count below.

## Table

| Column | Content |
|---|---|
| Sale | Reference 14px/600; caption 12px muted: "Retail POS · 1 item · Staff name" (wholesale adds buyer and approver) |
| Date | Paid or created time, `--ink-2`, no wrap |
| Payment | Method icon + label, or "Not recorded" |
| Status | Status badge |
| Amount | Right-aligned, 14px/600 tabular |
| (actions) | Visually hidden header; column hugs its buttons |

- Rows are 56px because the first cell has two lines (MASTER says 48px for single-line rows).
- The whole row opens Order details; buttons inside the row keep their own action. Keyboard users use the Details button.
- Row actions follow MASTER's interim pattern: Receipt / Record payment / Reconcile (secondary), View quote and Details (quiet), Cancel unpaid order (danger icon → confirm dialog "Cancel this unpaid order?" with "Keep order" / "Cancel order").
- Out for delivery (sent with Payment on delivery): Record payment, Delivery slip (secondary), and for owners and managers Cancel (danger icon → "Did the goods come back unpaid?"). Payment column shows "Payment on delivery"; the status is amber. While any are out, an info notice above the table gives the count and the amount to collect; they are not part of the unsettled count.
- Record payment stays secondary: several unpaid rows must not each carry a magenta button; the amber status already marks them.

## Order details dialog

720px wide. Facts as a three-column label/value grid (two on phones), no tinted tiles. Goods as hairline rows with the line total right; order total in Figure L (28px/700). Close is secondary: closing is not a decision.

## Responsive

- 641–1080px: the table scrolls inside the panel from 720px down, with the Sale column sticky.
- ≤640px: stacked records. Line 1: reference + status; line 2: date + amount (16px); line 3: payment; then the actions at 44px.
