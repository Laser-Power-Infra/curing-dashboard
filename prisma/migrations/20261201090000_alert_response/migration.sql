-- The person's answer to an alert, from the link in the WhatsApp message.
ALTER TABLE "alerts" ADD COLUMN "ackAt" TIMESTAMPTZ(3), ADD COLUMN "actionAt" TIMESTAMPTZ(3), ADD COLUMN "helpAt" TIMESTAMPTZ(3), ADD COLUMN "actionNote" TEXT;
