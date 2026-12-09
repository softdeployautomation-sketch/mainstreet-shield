\pset pager off
\pset format wrapped

SELECT '===== PROGRAM RECORD =====' AS section;
SELECT id, "name", source, status, "policyVersion", "policyRetrievedAt", createdAt, updatedAt FROM "Program" WHERE id='cmxe3xpeh0001kixozrkuzkzb';

SELECT '===== PROGRAM ELIGIBLE ASSETS =====' AS section;
SELECT jsonb_array_elements("eligibleAssets") AS eligible_asset FROM "Program" WHERE id='cmxe3xpeh0001kixozrkuzkzb' AND "eligibleAssets" IS NOT NULL;

SELECT '===== PROGRAM EXCLUDED ASSETS =====' AS section;
SELECT jsonb_array_elements("excludedAssets") AS excluded_asset FROM "Program" WHERE id='cmxe3xpeh0001kixozrkuzkzb' AND "excludedAssets" IS NOT NULL;

SELECT '===== PROGRAM RESTRICTED ASSETS =====' AS section;
SELECT jsonb_array_elements("restrictedAssets") AS restricted_asset FROM "Program" WHERE id='cmxe3xpeh0001kixozrkuzkzb' AND "restrictedAssets" IS NOT NULL;

SELECT '===== PROGRAM ASSESSMENT =====' AS section;
SELECT id, "programId", "planId", "scopeFingerprint", status, "approvedById", "approvedAt", "revokedAt", createdAt, updatedAt FROM "ProgramAssessment" WHERE id='cmxe3xpnf0009kixo6qu7d5jr';

SELECT '===== WORKFLOW PLAN =====' AS section;
SELECT id, "name", status, "companyId", "createdById", createdAt, updatedAt FROM "Workflow" WHERE id='cmxe3xpl40003kixo8txi2l0z';

SELECT '===== ASSET GROUP =====' AS section;
SELECT id, "name", "companyId", "programId", createdAt FROM "CompanyAssetGroup" WHERE id='cmxd5wsbb002dki3ochw63zcd';

SELECT '===== ALL ASSETS IN GROUP =====' AS section;
SELECT id, "companyId", "name", type, target, "inScope", priority, details, notes, "groupId", createdAt, updatedAt FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd' ORDER BY target;

SELECT '===== ASSET COUNTS =====' AS section;
SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE "inScope") AS in_scope, COUNT(*) FILTER (WHERE NOT "inScope") AS out_of_scope FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd';

SELECT '===== HONEY/HONEYS CHECK =====' AS section;
SELECT id, "name", type, target, "inScope" FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd' AND target ILIKE '%honey%';

SELECT '===== MISSING ASSETS CHECK =====' AS section;
SELECT id, "name", type, target, "inScope" FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd' AND target='https://testflight.apple.com/join/Y4cHu289';
SELECT id, "name", type, target, "inScope" FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd' AND target='com.bumblebff.app';

SELECT '===== UNLISTED RECORDS CHECK =====' AS section;
SELECT id, "name", type, target, "inScope" FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd' AND target IN ('api.geneva-staging.chat','bff.genzea.com');

SELECT '===== DUPLICATE TARGETS =====' AS section;
SELECT target, COUNT(*) as cnt FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd' GROUP BY target HAVING COUNT(*) > 1;

SELECT '===== APPROVAL TOKENS =====' AS section;
SELECT id, "userId", "workflowId", "runId", "stepId", action, "decidedById", "decidedAt", "expiresAt", "usedAt", createdAt FROM "ApprovalToken" WHERE "workflowId"='cmxe3xpl40003kixo8txi2l0z';