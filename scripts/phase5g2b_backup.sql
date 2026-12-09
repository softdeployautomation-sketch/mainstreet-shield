\pset pager off
\pset format wrapped

-- PHASE 5G-2B BACKUP: All affected records before changes
-- Generated: $(date)

SELECT '===== BACKUP: AFFECTED GROUP ASSETS =====' AS section;
SELECT id, "companyId", "name", type, target, "inScope", priority, details, notes, "groupId", createdAt, updatedAt FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd' ORDER BY target;

SELECT '===== BACKUP: HONEYS RECORD =====' AS section;
SELECT id, "companyId", "name", type, target, "inScope", priority, details, notes, "groupId", createdAt, updatedAt FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd' AND target ILIKE '%honey%';

SELECT '===== BACKUP: UNLISTED RECORDS =====' AS section;
SELECT id, "companyId", "name", type, target, "inScope", priority, details, notes, "groupId", createdAt, updatedAt FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd' AND target IN ('api.geneva-staging.chat','bff.genzea.com');

SELECT '===== BACKUP: PROGRAM RECORD =====' AS section;
SELECT id, "name", source, status, "policyVersion", "eligibleAssets", "excludedAssets", "restrictedAssets", createdAt, updatedAt FROM "Program" WHERE id='cmxe3xpeh0001kixozrkuzkzb';

SELECT '===== BACKUP: PROGRAM ASSESSMENT =====' AS section;
SELECT id, "programId", "planId", "scopeFingerprint", status, "approvedById", "approvedAt", "revokedAt", createdAt, updatedAt FROM "ProgramAssessment" WHERE id='cmxe3xpnf0009kixo6qu7d5jr';

SELECT '===== BACKUP: APPROVAL TOKENS =====' AS section;
SELECT id, "userId", "workflowId", "runId", "stepId", action, "decidedById", "decidedAt", "expiresAt", "usedAt", createdAt FROM "ApprovalToken" WHERE "workflowId"='cmxe3xpl40003kixo8txi2l0z';