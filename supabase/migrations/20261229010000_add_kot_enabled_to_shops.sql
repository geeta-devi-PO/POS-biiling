/*
# Add KOT (Kitchen Order Ticket) and POS font size to shops profile

1. Modified tables
- `public.shops`:
  - `kot_enabled` (boolean, not null, default false)
  - `pos_font_size` (smallint, not null, default 12)
*/

ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS kot_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS pos_font_size smallint NOT NULL DEFAULT 12;

