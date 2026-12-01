-- Rakhi gets every new Boiler Temp Log entry. Recipients can be changed in Settings › Escalation.
INSERT INTO "persons" ("id", "name", "role", "whatsapp", "active", "createdAt", "updatedAt", "createdBy")
VALUES ('rakhi', 'Rakhi', 'Boiler Temp Log updates', '+919331053199', true, now(), now(), 'migration')
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "escalation_rules" ("id", "trigger", "level", "anchor", "delayMinutes", "description", "active", "createdAt", "updatedAt", "updatedBy")
VALUES ('boiler-log-entry-1', 'BOILER_LOG_ENTRY', 1, 'FROM_EVENT', 0, 'Every new Boiler Temp Log entry → Rakhi', true, now(), now(), 'migration')
ON CONFLICT ("trigger", "level") DO NOTHING;

INSERT INTO "_EscalationRecipients" ("A", "B")
SELECT r."id", p."id" FROM "escalation_rules" r, "persons" p
WHERE r."trigger" = 'BOILER_LOG_ENTRY' AND r."level" = 1 AND p."name" = 'Rakhi'
ON CONFLICT DO NOTHING;
