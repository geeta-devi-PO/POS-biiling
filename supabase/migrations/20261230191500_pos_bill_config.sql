/*
# Customizable POS Receipt Fields & Footer Messages

1. Modified tables
- `public.shops`:
  - `pos_bill_config` (jsonb, nullable) — stores cashier label, footer messages, and visibility toggles for POS receipt fields.
*/

ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS pos_bill_config jsonb;

