-- Add BrowserAutomationRun + BrowserAutomationCodeRequest models and
-- browserAutomationMode / browserAutomationMailbox columns to UserSettings.

ALTER TABLE "UserSettings" ADD COLUMN "browserAutomationMode" TEXT NOT NULL DEFAULT 'assisted';
ALTER TABLE "UserSettings" ADD COLUMN "browserAutomationMailbox" TEXT;

CREATE TABLE "BrowserAutomationRun" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "targetUrl" TEXT NOT NULL,
    "spacebreakerSlug" TEXT NOT NULL,
    "sessionId" INTEGER,
    "jobId" INTEGER,
    "mode" TEXT NOT NULL,
    "automationMode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "blockerType" TEXT,
    "blockerDetail" JSON,
    "liveUrl" TEXT,
    "accountEmail" TEXT NOT NULL,
    "passwordEnc" TEXT,
    "authorizationRef" TEXT,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BrowserAutomationRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BrowserAutomationCodeRequest" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "answeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BrowserAutomationCodeRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BrowserAutomationRun_userId_status_idx" ON "BrowserAutomationRun"("userId", "status");
CREATE INDEX "BrowserAutomationRun_sessionId_idx" ON "BrowserAutomationRun"("sessionId");
CREATE INDEX "BrowserAutomationCodeRequest_runId_status_idx" ON "BrowserAutomationCodeRequest"("runId", "status");

ALTER TABLE "BrowserAutomationRun" ADD CONSTRAINT "BrowserAutomationRun_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BrowserAutomationCodeRequest" ADD CONSTRAINT "BrowserAutomationCodeRequest_runId_fkey"
  FOREIGN KEY ("runId") REFERENCES "BrowserAutomationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BrowserAutomationCodeRequest" ADD CONSTRAINT "BrowserAutomationCodeRequest_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;