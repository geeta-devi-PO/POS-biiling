/*
# Add GST and FSSAI numbers to shops

1. Modified tables
- `shops`:
  - `gst_number` (text, nullable) — shop GSTIN printed on bills
  - `fssai_number` (text, nullable) — shop FSSAI license number printed on bills
*/

ALTER TABLE shops ADD COLUMN IF NOT EXISTS gst_number text;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS fssai_number text;

