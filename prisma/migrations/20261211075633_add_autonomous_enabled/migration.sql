-- Add autonomousEnabled to UserSettings (MSS Agent autonomy toggle).
-- Defaults to false for existing rows; owner-scoped per user.
ALTER TABLE "UserSettings" ADD COLUMN "autonomousEnabled" BOOLEAN NOT NULL DEFAULT false;
