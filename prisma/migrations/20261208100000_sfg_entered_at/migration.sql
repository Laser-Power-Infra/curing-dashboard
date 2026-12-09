-- ERP "Entered" time (LASTUPDATE, IST) of the voucher line: the drum's unload time.
-- Kept here because the feed holds 3 days only and a drum can reach the dashboard later.
ALTER TABLE "sfg_production" ADD COLUMN "enteredAt" TIMESTAMPTZ(3);
