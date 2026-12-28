/*
# Add KOT (Kitchen Order Ticket) toggle to shops profile

1. Modified tables
- `public.shops`:
  - `kot_enabled` (boolean, not null, default false)
*/

ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS kot_enabled boolean NOT NULL DEFAULT false;

