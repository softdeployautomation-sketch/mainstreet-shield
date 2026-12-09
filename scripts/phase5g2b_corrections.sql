-- ============================================================================
-- PHASE 5G-2B: Controlled Bumble Asset-Group Reconciliation Corrections
-- ============================================================================
-- Pre-change state verified (VERIFIED IN DATABASE):
-- - Program has 50 eligible assets, 5 excluded (honey.bumble.com correct)
-- - Asset group: 56 assets (51 inScope, 5 outOfScope)
-- - Missing: testflight.apple.com URL, com.bumblebff.app
-- - honeys.bumble.com present (misspelled, inScope=false)
-- - bff.genzea.com, api.geneva-staging.chat present (unlisted, inScope=true)
-- - No duplicate targets
-- ============================================================================

BEGIN;

-- ============================================================================
-- CORRECTION A: Add missing eligible assets to the asset group
-- ============================================================================

-- A1: Add testflight.apple.com/join/Y4cHu289 (iOS TestFlight - eligible)
INSERT INTO "CompanyAsset" (
  id, "companyId", "name", type, target, "inScope", priority,
  details, notes, "groupId", "createdAt"
) VALUES (
  md5(random()::text || clock_timestamp()::text || 'phase5g2b_testflight'),
  'cmwq1h0pr001hki5gz2317ta9',
  'Bumble iOS TestFlight Invite Link',
  'mobile',
  'https://testflight.apple.com/join/Y4cHu289',
  true,
  0,
  'Official eligible asset from HackerOne scope page (March 17, 2026)',
  'Added Phase 5G-2B: missing eligible asset (was absent from group)',
  'cmxd5wsbb002dki3ochw63zcd',
  now()
);

-- A2: Add com.bumblebff.app (Android - eligible)
INSERT INTO "CompanyAsset" (
  id, "companyId", "name", type, target, "inScope", priority,
  details, notes, "groupId", "createdAt"
) VALUES (
  md5(random()::text || clock_timestamp()::text || 'phase5g2b_bumblebff'),
  'cmwq1h0pr001hki5gz2317ta9',
  'Bumble BFF Android App',
  'mobile',
  'com.bumblebff.app',
  true,
  0,
  'Official eligible asset from HackerOne scope page (March 17, 2026)',
  'Added Phase 5G-2B: missing eligible asset (was absent from group)',
  'cmxd5wsbb002dki3ochw63zcd',
  now()
);

-- ============================================================================
-- CORRECTION B: Fix historical spelling honeys.bumble.com -> honey.bumble.com
-- ============================================================================
-- Preserve historical traceability: keep the record ID, update target,
-- add note about the spelling correction. Remains excluded/out-of-scope.

UPDATE "CompanyAsset"
SET target = 'honey.bumble.com',
    "name" = 'Honey Bumble (excluded)',
    details = 'Historical spelling correction: was honeys.bumble.com. Official excluded identifier is honey.bumble.com.',
    notes = 'Phase 5G-2B: corrected misspelling from honeys.bumble.com to honey.bumble.com. Remains excluded/out-of-scope.'
WHERE "groupId" = 'cmxd5wsbb002dki3ochw63zcd'
  AND target = 'honeys.bumble.com';

-- ============================================================================
-- CORRECTION C: Unlisted records - preserve as-is, flag for operator review
-- ============================================================================
-- bff.genzea.com and api.geneva-staging.chat are NOT in the official scope.
-- They remain in the asset group with their current classification.
-- No changes made - flagged for operator decision (REQUIRES OPERATOR DECISION).
-- They are NOT in program.eligibleAssets, so Phase 5G-2A scope enforcement
-- already prevents them from entering assessment workflows.

-- ============================================================================
-- CORRECTION D: Preserve all existing official classifications
-- ============================================================================
-- No changes: all 50 eligible assets already in program record,
-- all 5 excluded assets already correct (honey.bumble.com spelling fixed).
-- No wildcard domains or inferred assets added.

COMMIT;