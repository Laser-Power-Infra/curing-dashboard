-- KGP HT Core Transfer Card, MD guide v2 (08-Dec-2026): the card reads the plant's Curing Sheet, not the drum table.
-- Run time back to 08:41 IST (MD mail of 08-Dec-2026). Cut-off date and product pattern are settings, not code.
UPDATE "settings" SET "value" = '"08:41"', "updatedAt" = now(), "updatedBy" = 'migration' WHERE "key" = 'card.runAt';
INSERT INTO "settings" ("key", "value", "description", "updatedAt", "updatedBy") VALUES
  ('card.cutoffDate', '"2026-11-01"', 'Transfer card scope: core production date on or after (YYYY-MM-DD)', now(), 'migration'),
  ('card.productPattern', '"^\\s*[13]\\s*C\\s*X"', 'Transfer card scope: Curing Log product matches this pattern (HT core only, any case)', now(), 'migration')
ON CONFLICT ("key") DO NOTHING;
-- The v1 scope (drum table line + item name) is no longer read.
DELETE FROM "settings" WHERE "key" IN ('card.line', 'card.itemContains');
