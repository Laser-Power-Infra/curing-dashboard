-- Material age / batch on the curing entry (guidelines 28-Nov §7), and which water tanks each boiler heats.
-- Both are new, empty columns: no existing row changes.
ALTER TABLE "curing_logs" ADD COLUMN "materialBatch" TEXT;
ALTER TABLE "boilers" ADD COLUMN "tankNos" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
