# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

(React/Vite web app, also installable as a PWA and wrapped by the *Mansu POS* Windows app, which opens the same hosted POS. The wrapper does not make the design language native.)

## Users

- **Cashiers and shop attendants:** sell at the counter of one physical shop in Ghana, on a dual-screen Windows terminal with a USB barcode scanner and an 80 mm thermal receipt printer. They need speed and few mistakes during a sale.
- **Store managers:** run shifts and the drawer, wholesale sales, stock control, purchasing, returns and staff checklists.
- **Business owners:** oversee sales, stock, prices, staff, approvals, audit history and settings.
- **Inventory administrators:** receive deliveries, run shelf counts, write off damage and keep products accurate.

Access is enforced by named owner / manager / cashier accounts with server-side permissions; a person's duty (e.g. sales representative, fulfilment officer) is assigned separately from their access role.

## Product Purpose

A commercial point-of-sale and business management application for the shop, supporting retail and wholesale operations. It sells from the shop's existing WooCommerce catalogue, so the shop and the website share one stock count. Success is fast, correct daily trading with trustworthy figures for the people who run the business.

## Positioning

The POS is connected to the shop's own WooCommerce store rather than keeping a separate stock pool: each sale creates a real WooCommerce order and lowers website stock, with stock re-checked before the order is created and before it is marked paid. It states its data scope truthfully: incomplete, stale, demo, locked or read-only states are labelled, never filled with invented figures.

## Operating Context

- Live at `pos.mansutrendzgh.com`, currently trading cash-only Retail; several capabilities sit behind separate approval switches (stock writes, product writes, returns, Wholesale, MoMo/card recording) and are off on live until approved.
- Counter hardware: Windows dual-screen terminal (cashier-facing screen used; no customer-display support), keyboard-wedge scanner (`F2` scan), Xprinter XP-80T receipts (58 mm, 80 mm and A4 layouts), cash drawer via the printer (Windows app only).
- Used on desktop and on mobile layouts; the business date is `Africa/Accra`; currency is GHS shown as GH₵.
- The shop's Wi-Fi provider has been known to block the POS domain; connectivity problems are not always the app's fault.

## Capabilities and Constraints

Workflows that exist in the application today:

- **Retail sales and checkout:** search/scan, categories, product options, cart, held sales, cash received and change, receipts.
- **Wholesale sales and pricing:** owner/manager only; negotiated all-in unit prices, quote review and approval, full payment before goods leave; private per-product wholesale price defaults.
- **Product management:** products and categories directories; add/edit products with photos, sizes and colours (published to the website, behind a switch).
- **Inventory and stock management:** inventory view, stock control (receive, write-off, counts, owner price changes), physical stock counts, stock safety review, purchasing (suppliers, purchase orders, receiving, cost, reorder list).
- **Customer management:** limited to named Wholesale buyers. There are no general retail customer profiles; do not invent them.
- **Sales and transaction history:** sales history, orders, customer returns, payment reconciliation, recovery queue for interrupted sales, shifts and drawer.
- **Reporting and analytics:** overview, reports and analytics, CSV export, weekly staff scorecard.
- **User and staff management:** staff and permissions, daily staff operations, audit log.
- **Business settings and administration:** settings and connection, shop setup, billing, feedback and support.

Constraints for UI work (binding, from the owner):

- Preserve existing functionality, application architecture, database structures, API contracts, authentication, permissions and integrations.
- No database or production configuration changes as part of UI redesign work.
- Do not introduce visual changes that interfere with existing workflows (cart idempotency, stock limits, recovery, receipt print dimensions, the offline safety notice).

Open decision: the product name is written several ways (`MansuTRENDZGh POS` in the owner's brief, `MansutRENDZGH POS` as the Windows product name, `MansuTRENDZGH` in the installer file name, *Mansu POS* in docs). Confirm one spelling before changing visible branding.

## Brand Commitments

Design goals the owner stated:

- Premium commercial software appearance, with minimal unnecessary decoration.
- Fast and efficient daily operations.
- Clear information hierarchy and easy-to-read financial figures.
- Professional data tables and consistent navigation.
- Responsive desktop and mobile layouts.
- Excellent usability for cashiers and managers.

Visual detail (palette, type, components) lives in DESIGN.md, not here.

## Evidence on Hand

- Real catalogue, prices and photos come from the connected WooCommerce store; the isolated demo workspace uses labelled practice data and illustrations.
- No testimonials, customer case studies, benchmarks or third-party certifications exist; do not fabricate them.

## Product Principles

1. Functionality comes before decoration.
2. Financial information must be easy to read.
3. Important actions must be easy to locate.
4. Avoid unnecessary visual complexity.
5. Maintain consistent components throughout the application.
6. Do not introduce visual changes that interfere with existing workflows.

## Accessibility & Inclusion

The project already tests against WCAG A/AA with axe (`npm run test:a11y`), including a 320px no-overflow check. Status is always conveyed in words or icons, never by colour alone.
