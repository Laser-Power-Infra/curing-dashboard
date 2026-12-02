-- KGP HT Core Transfer Card (MD guide v1, 30-Nov-2026).
ALTER TABLE "requisitions" ADD COLUMN "lorryNo" TEXT, ADD COLUMN "loadingAt" TIMESTAMPTZ(3);

CREATE TABLE "transfer_cards" (
    "id" TEXT NOT NULL,
    "cardDate" DATE NOT NULL,
    "rev" INTEGER NOT NULL,
    "pdf" BYTEA NOT NULL,
    "s1Drums" INTEGER NOT NULL,
    "s1M" DECIMAL(12,2) NOT NULL,
    "s2Drums" INTEGER NOT NULL,
    "s2M" DECIMAL(12,2) NOT NULL,
    "generatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "generatedBy" TEXT NOT NULL,
    "mailStatus" TEXT,
    "mailError" TEXT,
    CONSTRAINT "transfer_cards_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "transfer_cards_cardDate_rev_key" ON "transfer_cards"("cardDate", "rev");

-- Recipients, run time and scope live here, not in code (guide §9.13). Edit the rows to change them.
INSERT INTO "settings" ("key", "value", "description", "updatedAt", "updatedBy") VALUES
  ('card.runAt', '"08:41"', 'Transfer card: daily run time, IST (HH:mm)', now(), 'migration'),
  ('card.line', '"Sioplas 4"', 'Transfer card scope: line name', now(), 'migration'),
  ('card.itemContains', '"CORE INSULATED"', 'Transfer card scope: item name contains (any case)', now(), 'migration'),
  ('card.to', '["logistic@laserpowerinfra.com","sambhu@laserpowerinfra.com","jayantaghosh@laserpowerinfra.com","mukesh.sharma@laserpowerinfra.com","kkhanra451@gmail.com","devikapan@gmail.com"]', 'Transfer card: mail To', now(), 'migration'),
  ('card.cc', '["deepak@laserpowerinfra.com"]', 'Transfer card: mail Cc (the MD). Also the only recipient when the card fails.', now(), 'migration')
ON CONFLICT ("key") DO NOTHING;
