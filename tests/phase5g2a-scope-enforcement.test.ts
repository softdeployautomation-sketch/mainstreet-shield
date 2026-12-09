import { describe, it } from "node:test";
import assert from "node:assert";

import {
  validateAssetsForAssessment,
  validateProgramScope,
} from "../lib/assessment/program";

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

const RESTRICTED_ASSETS: Array<{ target: string; type?: string; source: string; restriction?: string; reason?: string }> = [];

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
    createdAt: new Date(),
    updatedAt: new Date(),
  };

describe("validateAssetsForAssessment — eligible assets", () => {
  it("accepts www.bumble.com (eligible, web)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "www.bumble.com", type: "web" },
    ]);
    assert.equal(results.length, 1);
    assert.equal(results[0].eligible, true);
    assert.equal(results[0].classification, "eligible");
    assert.equal(results[0].reason, null);
  });

  it("accepts bma.bumble.com (eligible, web)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "bma.bumble.com", type: "web" },
    ]);
    assert.equal(results[0].eligible, true);
    assert.equal(results[0].classification, "eligible");
  });

  it("accepts com.bumblebff.app (eligible, mobile)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "com.bumblebff.app", type: "mobile" },
    ]);
    assert.equal(results[0].eligible, true);
    assert.equal(results[0].classification, "eligible");
  });

  it("accepts testflight URL (eligible, ios)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "https://testflight.apple.com/join/Y4cHu289", type: "ios" },
    ]);
    assert.equal(results[0].eligible, true);
    assert.equal(results[0].classification, "eligible");
  });

  it("accepts multiple eligible assets in one call", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "www.bumble.com", type: "web" },
      { target: "bma.bumble.com", type: "web" },
      { target: "com.bumblebff.app", type: "mobile" },
    ]);
    assert.equal(results.length, 3);
    assert.equal(results.filter((r) => r.eligible).length, 3);
  });
});

describe("validateAssetsForAssessment — ineligible assets", () => {
  it("rejects an asset not in the eligible list", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "api.geneva-staging.chat", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "not_eligible");
    assert.match(results[0].reason!, /not in the eligible asset list/);
  });

  it("rejects bff.genzea.com (not in eligible list)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "bff.genzea.com", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "not_eligible");
  });
});

describe("validateAssetsForAssessment — excluded assets", () => {
  it("rejects honey.bumble.com (correct spelling, excluded)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "honey.bumble.com", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "excluded");
    assert.match(results[0].reason!, /explicitly excluded/);
  });

  it("rejects thebeehive.bumble.com (excluded)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "thebeehive.bumble.com", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "excluded");
  });

  it("rejects shop.bumble.com (excluded)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "shop.bumble.com", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "excluded");
  });

  it("rejects brand.bumble.com (excluded)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "brand.bumble.com", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "excluded");
  });

  it("rejects blog.bumble.com (excluded)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "blog.bumble.com", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "excluded");
  });
});

describe("validateAssetsForAssessment — restricted assets", () => {
  it("rejects a restricted asset", () => {
    const prog = makeProgram({
      restrictedAssets: [
        {
          target: "api.geneva-staging.chat",
          type: "web",
          source: "HackerOne scope",
          restriction: "no_automated_scanning",
          reason: "Partner agreement restricts automated testing",
        },
      ],
    });
    const results = validateAssetsForAssessment(prog, [
      { target: "api.geneva-staging.chat", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "restricted");
    assert.match(results[0].reason!, /restricted/);
  });
});

describe("validateAssetsForAssessment — cross-program rejection", () => {
  it("rejects an asset eligible for a different program", () => {
    const other = makeProgram({
      name: "Other Program",
      eligibleAssets: [
        { target: "target-other-program.com", type: "web", source: "Other" },
      ],
      excludedAssets: [],
      restrictedAssets: [],
    });
    const results = validateAssetsForAssessment(other, [
      { target: "www.bumble.com", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "not_eligible");
  });
});

describe("validateAssetsForAssessment — unknown assets", () => {
  it("rejects an unknown asset", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "completely.unknown.example.invalid", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "not_eligible");
    assert.match(results[0].reason!, /not in the eligible asset list/);
  });
});

describe("validateAssetsForAssessment — type mismatch", () => {
  it("rejects when provided type does not match eligible entry type", () => {
    const prog = makeProgram({
      eligibleAssets: [
        { target: "typed.asset.com", type: "web", source: "scope" },
      ],
      excludedAssets: [],
      restrictedAssets: [],
    });
    const results = validateAssetsForAssessment(prog, [
      { target: "typed.asset.com", type: "mobile" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "type_mismatch");
    assert.match(results[0].reason!, /type mismatch/);
  });

  it("accepts when type matches eligible entry type", () => {
    const prog = makeProgram({
      eligibleAssets: [
        { target: "typed.asset.com", type: "web", source: "scope" },
      ],
      excludedAssets: [],
      restrictedAssets: [],
    });
    const results = validateAssetsForAssessment(prog, [
      { target: "typed.asset.com", type: "web" },
    ]);
    assert.equal(results[0].eligible, true);
    assert.equal(results[0].classification, "eligible");
  });

  it("accepts when no type provided (type not required for eligibility)", () => {
    const prog = makeProgram({
      eligibleAssets: [
        { target: "typed.asset.com", type: "web", source: "scope" },
      ],
      excludedAssets: [],
      restrictedAssets: [],
    });
    const results = validateAssetsForAssessment(prog, [
      { target: "typed.asset.com" },
    ]);
    assert.equal(results[0].eligible, true);
    assert.equal(results[0].classification, "eligible");
  });
});

describe("validateAssetsForAssessment — spelling/identifier mismatch", () => {
  it("rejects honeys.bumble.com (historical misspelling of honey.bumble.com)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "honeys.bumble.com", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "not_eligible");
    assert.match(results[0].reason!, /not in the eligible asset list/);
  });

  it("rejects www.BUMBLE.COM (case difference — exact match required)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "www.BUMBLE.COM", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "not_eligible");
  });

  it("rejects www.bumble.com/ (trailing slash — exact match required)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "www.bumble.com/", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "not_eligible");
  });
});
}
describe("validateAssetsForAssessment — restricted assets", () => {
  it("rejects a restricted asset", () => {
    const prog = makeProgram({
      restrictedAssets: [
        {
          target: "api.geneva-staging.chat",
          type: "web",
          source: "HackerOne scope",
          restriction: "no_automated_scanning",
          reason: "Partner agreement restricts automated testing",
        },
      ],
    });
    const results = validateAssetsForAssessment(prog, [
      { target: "api.geneva-staging.chat", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "restricted");
    assert.match(results[0].reason!, /restricted/);
  });
});

describe("validateAssetsForAssessment — cross-program rejection", () => {
  it("rejects an asset eligible for a different program", () => {
    const other = makeProgram({
      name: "Other Program",
      eligibleAssets: [
        { target: "target-other-program.com", type: "web", source: "Other" },
      ],
      excludedAssets: [],
      restrictedAssets: [],
    });
    const results = validateAssetsForAssessment(other, [
      { target: "www.bumble.com", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "not_eligible");
  });
});

describe("validateAssetsForAssessment — unknown assets", () => {
  it("rejects an unknown asset", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "completely.unknown.example.invalid", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "not_eligible");
    assert.match(results[0].reason!, /not in the eligible asset list/);
  });
});

describe("validateAssetsForAssessment — type mismatch", () => {
  it("rejects when provided type does not match eligible entry type", () => {
    const prog = makeProgram({
      eligibleAssets: [
        { target: "typed.asset.com", type: "web", source: "scope" },
      ],
      excludedAssets: [],
      restrictedAssets: [],
    });
    const results = validateAssetsForAssessment(prog, [
      { target: "typed.asset.com", type: "mobile" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "type_mismatch");
    assert.match(results[0].reason!, /type mismatch/);
  });

  it("accepts when type matches eligible entry type", () => {
    const prog = makeProgram({
      eligibleAssets: [
        { target: "typed.asset.com", type: "web", source: "scope" },
      ],
      excludedAssets: [],
      restrictedAssets: [],
    });
    const results = validateAssetsForAssessment(prog, [
      { target: "typed.asset.com", type: "web" },
    ]);
    assert.equal(results[0].eligible, true);
    assert.equal(results[0].classification, "eligible");
  });

  it("accepts when no type provided (type not required for eligibility)", () => {
    const prog = makeProgram({
      eligibleAssets: [
        { target: "typed.asset.com", type: "web", source: "scope" },
      ],
      excludedAssets: [],
      restrictedAssets: [],
    });
    const results = validateAssetsForAssessment(prog, [
      { target: "typed.asset.com" },
    ]);
    assert.equal(results[0].eligible, true);
    assert.equal(results[0].classification, "eligible");
  });
});



describe("validateAssetsForAssessment — spelling/identifier mismatch", () => {
  it("rejects honeys.bumble.com (historical misspelling of honey.bumble.com)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "honeys.bumble.com", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "not_eligible");
    assert.match(results[0].reason!, /not in the eligible asset list/);
  });

  it("rejects www.BUMBLE.COM (case difference — exact match required)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "www.BUMBLE.COM", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "not_eligible");
  });

  it("rejects www.bumble.com/ (trailing slash — exact match required)", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "www.bumble.com/", type: "web" },
    ]);
    assert.equal(results[0].eligible, false);
    assert.equal(results[0].classification, "not_eligible");
  });
});



describe("validateProgramScope — mixed asset lists", () => {
  it("returns eligible and rejected separately for mixed lists", () => {
    const prog = makeProgram();
    const validation = validateProgramScope(prog, [
      { target: "www.bumble.com", type: "web" },
      { target: "honey.bumble.com", type: "web" },
      { target: "api.geneva-staging.chat", type: "web" },
      { target: "com.bumblebff.app", type: "mobile" },
    ]);
    assert.equal(validation.allEligible, false);
    assert.equal(validation.eligible.length, 2);
    assert.equal(validation.rejected.length, 2);
    assert.equal(
      validation.eligible.map((r) => r.target).sort().join(","),
      "com.bumblebff.app,www.bumble.com"
    );
    assert.equal(
      validation.rejected.map((r) => r.target).sort().join(","),
      "api.geneva-staging.chat,honey.bumble.com"
    );
    for (const r of validation.rejected) {
      assert.ok(r.reason, `rejection reason missing for ${r.target}`);
      assert.equal(r.eligible, false);
    }
  });

  it("allEligible is true when all assets pass", () => {
    const prog = makeProgram();
    const validation = validateProgramScope(prog, [
      { target: "www.bumble.com", type: "web" },
      { target: "bma.bumble.com", type: "web" },
    ]);
    assert.equal(validation.allEligible, true);
    assert.equal(validation.eligible.length, 2);
    assert.equal(validation.rejected.length, 0);
  });
});



describe("validateAssetsForAssessment — return type shape", () => {
  it("returns AssetValidationResult[] with required fields", () => {
    const prog = makeProgram();
    const results = validateAssetsForAssessment(prog, [
      { target: "www.bumble.com", type: "web" },
    ]);
    assert.equal(Array.isArray(results), true);
    const r = results[0];
    assert.equal(typeof r.target, "string");
    assert.equal(typeof r.eligible, "boolean");
    assert.equal(
      ["eligible", "excluded", "restricted", "not_eligible", "type_mismatch"].includes(
        r.classification
      ),
      true
    );
    if (r.reason !== null) {
      assert.equal(typeof r.reason, "string");
    }
  });
});


