ALTER TYPE "DebateStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';

ALTER TABLE "debates" ADD COLUMN IF NOT EXISTS "scheduledAt" TIMESTAMPTZ(6);

UPDATE "debates"
SET "scheduledAt" = "startsAt"
WHERE "scheduledAt" IS NULL AND "startsAt" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "debates_status_scheduledAt_idx" ON "debates" ("status", "scheduledAt");
