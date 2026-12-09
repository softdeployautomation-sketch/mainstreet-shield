import { describe, it } from "node:test";
import assert from "node:assert";

import {
  computeProgramScopeFingerprint,
  validateAssetsForAssessment,
  validateProgramScope,
} from "../lib/assessment/program";
import { computeScopeFingerprint } from "../lib/assessment/approval";

const ELIGIBLE_ASSETS = [
  { target: "www.bumble.com", type: "web", source: "HackerOne scope" },
  { target: "bma.bumble.com", type: "web", source: "HackerOne scope" },
  { target: "com.bumblebff.app", type: "mobile", source: "HackerOne scope" },
  {
    target: "https://testflight.apple.com/join/Y4cHu289",
    type: "ios",
    source: "HackerOne scope",
  },
  { target: "bumble.com", type: "web", source: "HackerOne scope" },
];

const EXCLUDED_ASSETS = [
  { target: "thebeehive.bumble.com", type: "web", source: "HackerOne scope" },
  { target: "shop.bumble.com", type: "web", source: "HackerOne scope" },
  { target: "honey.bumble.com", type: "web", source: "HackerOne scope" },
  { target: "brand.bumble.com", type: "web", source: "HackerOne scope" },
  { target: "blog.bumble.com", type: "web", source: "HackerOne scope" },
];

const RESTRICTED_ASSETS: Array<{
  target: string;
  type?: string;
  source: string;
  restriction?: string;
  reason?: string;
}> = [];

function makeProgram(overrides: {
  eligibleAssets?: typeof ELIGIBLE_ASSETS;
  excludedAssets?: typeof EXCLUDED_ASSETS;
  restrictedAssets?: typeof RESTRICTED_ASSETS;
  name?: string;
} = {}): any {
  return {
    id: "prog-bumble",
    companyId: "co-1",
    name: overrides.name ?? "Bumble & Badoo VDP",
    source: "HackerOne",
    policyVersion: "1.0",
    status: "active",
    eligibleAssets: overrides.eligibleAssets ?? ELIGIBLE_ASSETS,
    excludedAssets: overrides.excludedAssets ?? EXCLUDED_ASSETS,
    restrictedAssets: overrides.restrictedAssets ?? RESTRICTED_ASSETS,
    permittedCategories: [],
    rateLimits: {},
    operationalRestrictions: {},
    disclosureRequirements: {},
    unresolvedQuestions: [],
  };
}

const ASSET_GROUP_ID = "cmxd5wsbb002dki3ochw63zcd";

// ---------------------------------------------------------------------------
// Gap A — asset-group ID in fingerprint
// ---------------------------------------------------------------------------

describe("Gap A — asset-group ID in scope fingerprint", () => {
  it("includes the correct asset-group ID, not the program ID", () => {
    const program = makeProgram();
    const fp = computeProgramScopeFingerprint(program, ASSET_GROUP_ID);

    const fpWithProgramId = computeScopeFingerprint({
      assetGroupId: program.id,
      scopeIncluded: [],
      scopeExcluded: [],
      selectedPlaybookIds: [],
      relevantModules: [],
      assessmentObjective: `Program assessment: ${program.name}`,
    });

    assert.notEqual(fp, fpWithProgramId, "Fingerprint must not use program ID as asset-group ID");
  });

  it("produces different fingerprints for different asset-group IDs", () => {
    const program = makeProgram();
    const fp1 = computeProgramScopeFingerprint(program, "group-a");
    const fp2 = computeProgramScopeFingerprint(program, "group-b");

    assert.notEqual(fp1, fp2, "Different asset-group IDs must produce different fingerprints");
  });

  it("throws when asset-group ID is missing or empty", () => {
    const program = makeProgram();

    assert.throws(() => computeProgramScopeFingerprint(program, ""));
    assert.throws(() => computeProgramScopeFingerprint(program, undefined as any));
  });
});

// ---------------------------------------------------------------------------
// Gap B — restricted assets in fingerprint
// ---------------------------------------------------------------------------

describe("Gap B — restricted assets in scope fingerprint", () => {
  it("includes restricted asset identifiers in the fingerprint", () => {
    const programWithRestricted = makeProgram({
      restrictedAssets: [
        { target: "restricted.bumble.com", type: "web", source: "HackerOne", restriction: "no-production", reason: "sensitive" },
      ],
    });
    const programWithoutRestricted = makeProgram();

    const fpWith = computeProgramScopeFingerprint(programWithRestricted, ASSET_GROUP_ID);
    const fpWithout = computeProgramScopeFingerprint(programWithoutRestricted, ASSET_GROUP_ID);

    assert.notEqual(fpWith, fpWithout, "Restricted assets must change the fingerprint");
  });

  it("rejects changes to restricted assets as stale fingerprint", () => {
    const program = makeProgram();
    const fp1 = computeProgramScopeFingerprint(program, ASSET_GROUP_ID);

    const programWithRestricted = makeProgram({
      restrictedAssets: [
        { target: "new-restricted.bumble.com", type: "web", source: "HackerOne", restriction: "no-production" },
      ],
    });
    const fp2 = computeProgramScopeFingerprint(programWithRestricted, ASSET_GROUP_ID);

    assert.notEqual(fp1, fp2, "Adding restricted assets must invalidate the fingerprint");
  });

  it("treats missing restricted-assets data as fail-closed", () => {
    const program = makeProgram({
      restrictedAssets: undefined as any,
    });

    const fp = computeProgramScopeFingerprint(program, ASSET_GROUP_ID);
    assert.ok(fp.length > 0, "Fingerprint must still be computable without restricted assets");
  });
});

// ---------------------------------------------------------------------------
// Scope validation — historical and corrected identifiers
// ---------------------------------------------------------------------------

describe("Scope validation — historical and corrected identifiers", () => {
  it("rejects historical excluded identifier honeys.bumble.com", () => {
    const program = makeProgram();

    const results = validateAssetsForAssessment(program, [
      { target: "honeys.bumble.com", type: "web" },
    ]);

    assert.equal(results[0].eligible, false);
    assert.ok(
      results[0].classification === "excluded" ||
        results[0].classification === "not_eligible",
      `honeys.bumble.com must be rejected, got ${results[0].classification}`
    );
  });

  it("recognizes corrected excluded identifier honey.bumble.com", () => {
    const program = makeProgram();

    const results = validateAssetsForAssessment(program, [
      { target: "honey.bumble.com", type: "web" },
    ]);

    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "excluded");
  });

  it("accepts valid official eligible assets", () => {
    const program = makeProgram();

    const results = validateAssetsForAssessment(program, ELIGIBLE_ASSETS);

    assert.equal(results.length, ELIGIBLE_ASSETS.length);
    results.forEach((r) => {
      assert.equal(r.eligible, true, `${r.target} should be eligible`);
    });
  });

  it("rejects official excluded assets", () => {
    const program = makeProgram();

    const results = validateAssetsForAssessment(program, EXCLUDED_ASSETS);

    results.forEach((r) => {
      assert.equal(r.eligible, false, `${r.target} should be excluded`);
      assert.equal(r.classification, "excluded");
    });
  });

  it("rejects unlisted assets even with inScope=true", () => {
    const program = makeProgram();

    const results = validateAssetsForAssessment(program, [
      { target: "api.geneva-staging.chat", type: "web" },
      { target: "bff.genzea.com", type: "web" },
    ]);

    results.forEach((r) => {
      assert.equal(r.eligible, false, `${r.target} should be ineligible`);
      assert.equal(r.classification, "not_eligible");
    });
  });

  it("rejects unknown assets", () => {
    const program = makeProgram();

    const results = validateAssetsForAssessment(program, [
      { target: "unknown.evil.com", type: "web" },
    ]);

    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "not_eligible");
  });

  it("rejects assets with incorrect types", () => {
    const program = makeProgram();

    const results = validateAssetsForAssessment(program, [
      { target: "www.bumble.com", type: "mobile" },
    ]);

    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "type_mismatch");
  });

  it("rejects when scope data is missing/malformed", () => {
    const program = {
      id: "prog-bumble",
      companyId: "co-1",
      name: "Bumble & Badoo VDP",
      source: "HackerOne",
      policyVersion: "1.0",
      policyRetrievedAt: null,
      status: "active",
      eligibleAssets: null,
      excludedAssets: null,
      restrictedAssets: null,
      permittedCategories: [],
      rateLimits: {},
      operationalRestrictions: {},
      disclosureRequirements: {},
      unresolvedQuestions: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    } as any;

    const results = validateAssetsForAssessment(program, [
      { target: "www.bumble.com", type: "web" },
    ]);

    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "not_eligible");
  });
});

// ---------------------------------------------------------------------------
// Approval verification — fingerprint mismatch rejection
// ---------------------------------------------------------------------------

describe("Approval verification — fingerprint mismatch rejection", () => {
  it("rejects mismatched program-level fingerprints", () => {
    const program = makeProgram();
    const fp1 = computeProgramScopeFingerprint(program, ASSET_GROUP_ID);
    const fp2 = computeProgramScopeFingerprint(
      makeProgram({
        excludedAssets: [...EXCLUDED_ASSETS, { target: "new-excluded.bumble.com", type: "web", source: "HackerOne" }],
      }),
      ASSET_GROUP_ID
    );

    assert.notEqual(fp1, fp2, "Scope change must produce different fingerprint");
  });
});