# Project memory

## Product intent & audience

- Multi-tenant POS billing + inventory web app (GoFrugal-style), serving real clients; first client is **Bai Behen Dosa** (South Indian food shop).
- Core flows: sign-in/shop accounts, billing/register, inventory, sales history, dashboard, reports, settings.
- Multi-tenant: each account (email/password auth) owns a private shop; new signups get a shop named "Bai Behen Dosa" seeded with 16 South Indian items with stock levels and low-stock thresholds.
- Supabase persistence: products, bills, bill line items; stock decrements on sale; over-selling blocked; bill numbers (INV-000001) unique per shop.
- Daily sales summary report: pick a date (default today) → revenue, bills count, discounts, tax, avg bill, cash vs digital split with per-method breakdown, top-selling items by qty, day's bills list, and a printable day-close report for end-of-day register counts.

## Brand personality & voice

- Practical, operational tool tone; emphasizes speed and reliability (one-tap stock nudges, auto receipt printing, printable day-close reports).

## Visual design & UX direction

- Sign-in screen first; after auth, tabbed navigation: Billing, Inventory, Sales, Dashboard, Reports, Settings.
- Billing: product grid + cart (qty, discount, payment method Cash/Card/UPI/Other), receipt on completion, prices in shop currency.
- Inventory: searchable table, stock value, low/out-of-stock counters, inline stock up/down, add/edit/delete, low-stock rows highlighted.
- Sales: today's takings + all-time revenue, expandable bill detail.
- Dashboard: daily sales stat, 14-day revenue chart, best sellers, restock alerts, recent bills.
- Reports: cash vs digital shown as side-by-side bars with percentages; top sellers ranked with quantity bars; day report prints in same receipt format as bill printer.
- Settings: shop name, currency (rupee default, more/custom symbol), tax rate % — updates billing/receipts live.
- Vite + React, JSX, Tailwind, lucide-react icons, `@/` alias.

## Decisions, constraints & rationale

- Multi-tenancy via shop accounts; per-shop data isolation (products, bills, settings, reports).
- Currency rupees by default, customizable per shop; tax rate is per-shop setting.
- Product code uniqueness enforced via plain index (not table constraint) to support per-shop bill numbering migrations.
- Reports require bill line items to be included in the query for item counts (a fix that was needed during build).
- Old dollar demo grocery products removed; seed data is the dosa menu for new shops only.

## Open questions & assumptions

- Unclear whether existing pre-migration accounts/shops need data migration or only new signups matter.
- Assumed one shop per account; multi-outlet support not addressed.
- Printed day report layout unverified on real receipt roll — client should test a printout.
- Sign-up + first-sale flow not yet user-verified in the live app.