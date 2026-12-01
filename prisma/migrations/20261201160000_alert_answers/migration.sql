-- Every tap on the alert reply page: [{ "answer": "ACK"|"DONE"|"HELP", "at": ISO time, "note": text|null }].
-- Each answer can be given at most twice (lib/alert-link.ts ANSWER_LIMIT); then its button is locked.
ALTER TABLE "alerts" ADD COLUMN "answers" JSONB NOT NULL DEFAULT '[]';
