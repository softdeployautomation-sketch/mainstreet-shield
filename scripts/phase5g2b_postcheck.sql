\pset pager off
\pset format wrapped

SELECT '===== POST-CHANGE: ASSET GROUP COUNTS =====' AS section;
SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE "inScope") AS in_scope, COUNT(*) FILTER (WHERE NOT "inScope") AS out_of_scope FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd';

SELECT '===== POST-CHANGE: ALL ASSETS IN GROUP =====' AS section;
SELECT id, "name", type, target, "inScope", priority, details, notes FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd' ORDER BY target;

SELECT '===== POST-CHANGE: HONEY/HONEYS CHECK =====' AS section;
SELECT id, "name", type, target, "inScope", details FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd' AND target ILIKE '%honey%';

SELECT '===== POST-CHANGE: MISSING ASSETS NOW PRESENT =====' AS section;
SELECT id, "name", type, target, "inScope", notes FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd' AND target='https://testflight.apple.com/join/Y4cHu289';
SELECT id, "name", type, target, "inScope", notes FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd' AND target='com.bumblebff.app';

SELECT '===== POST-CHANGE: UNLISTED RECORDS (preserved) =====' AS section;
SELECT id, "name", type, target, "inScope", notes FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd' AND target IN ('api.geneva-staging.chat','bff.genzea.com');

SELECT '===== POST-CHANGE: DUPLICATE TARGETS =====' AS section;
SELECT target, COUNT(*) as cnt FROM "CompanyAsset" WHERE "groupId"='cmxd5wsbb002dki3ochw63zcd' GROUP BY target HAVING COUNT(*) > 1;

SELECT '===== POST-CHANGE: PROGRAM EXCLUDED ASSETS =====' AS section;
SELECT jsonb_array_elements("excludedAssets") AS excluded_asset FROM "Program" WHERE id='cmxe3xpeh0001kixozrkuzkzb' AND "excludedAssets" IS NOT NULL;

SELECT '===== POST-CHANGE: PROGRAM ELIGIBLE COUNT =====' AS section;
SELECT jsonb_array_length("eligibleAssets") AS eligible_count FROM "Program" WHERE id='cmxe3xpeh0001kixozrkuzkzb';

SELECT '===== POST-CHANGE: PROGRAM EXCLUDED COUNT =====' AS section;
SELECT jsonb_array_length("excludedAssets") AS excluded_count FROM "Program" WHERE id='cmxe3xpeh0001kixozrkuzkzb';