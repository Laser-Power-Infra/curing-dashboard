-- The Boiler Temp Log import keyed a row on all its cells, so a reading was saved again each time the operator
-- filled in fuel or name. It now keys on date + time. Keep the newest (most filled-in) copy of each reading.
DELETE FROM "boiler_temp_log" a
USING "boiler_temp_log" b
WHERE split_part(a."rowKey", '|', 1) = split_part(b."rowKey", '|', 1)
  AND split_part(a."rowKey", '|', 2) = split_part(b."rowKey", '|', 2)
  AND (a."createdAt", a."id") < (b."createdAt", b."id");

UPDATE "boiler_temp_log" SET "rowKey" = split_part("rowKey", '|', 1) || '|' || split_part("rowKey", '|', 2);
