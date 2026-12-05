/*
# Per-shop bill numbers

1. Plain-English explanation
Bill numbers are counted per shop (first bill of any shop is INV-000001).
Previously they were unique across the whole system, which would make the
second shop's very first sale fail with a duplicate number. Now uniqueness
applies within a shop only.

2. Modified tables
- `bills`: global unique constraint on `bill_number` replaced by a per-shop
  unique index on (shop_id, bill_number).

3. Security
No policy changes.

4. Important notes
- Old demo bills with NULL shop_id never conflict (NULLs don't collide in
  unique indexes).
*/

ALTER TABLE bills DROP CONSTRAINT IF EXISTS bills_bill_number_key;

CREATE UNIQUE INDEX IF NOT EXISTS bills_shop_number_key ON bills(shop_id, bill_number);
