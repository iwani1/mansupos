# Sales reports: page rules

Overrides `../MASTER.md` for the Reports page. Only the period controls (`.report-controls.ds` in `src/records.css`) follow the approved system so far; the figures and charts below them still use the older sheets.

- One panel above the figures: a segmented Daily / Weekly / Monthly / Recent days control, Previous and Next buttons around the period's dates, a button back to the current period (only when away from it), and Go to date.
- The selected view uses `--brand-soft` with `--brand-ink` text. All controls are 44px high.
- One line says what the figures are compared with. Each figure then gives the change in words ("Up 12% · was GH₵500.00"), never by colour alone. With nothing to divide by, show the amount, not a percentage.
- Next is disabled at the current period; Previous is disabled at the first recorded sale.
- Daily charts sales by hour, Weekly and Monthly by day. Only today's bar is highlighted.
