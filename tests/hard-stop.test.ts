import { describe, it } from "node:test";
import * as assert from "node:assert";
import { isHardStopAction } from "../lib/email";

describe("isHardStopAction (hard-stop classifier)", () => {
  it("returns false for a normal, in-scope action", () => {
    assert.equal(
      isHardStopAction({ action: "Scan assets", target: "example.com", details: "routine recon", risk: "low" }),
      false,
    );
  });

  it("returns true for scope change", () => {
    assert.equal(
      isHardStopAction({ action: "Change scope", target: "example.com", details: "add asset to scope", risk: "medium" }),
      true,
    );
    assert.equal(
      isHardStopAction({ action: "Add to scope", target: "new-asset.com", details: "", risk: "low" }),
      true,
    );
    assert.equal(
      isHardStopAction({ action: "Modify scope", target: "", details: "remove asset from scope", risk: "high" }),
      true,
    );
  });

  it("returns true for PII beyond necessity", () => {
    assert.equal(
      isHardStopAction({ action: "Extract PII", target: "db", details: "collect ssn and credit card numbers", risk: "high" }),
      true,
    );
    assert.equal(
      isHardStopAction({ action: "Get password", target: "user", details: "retrieve user password", risk: "medium" }),
      true,
    );
    assert.equal(
      isHardStopAction({ action: "Read API key", target: "config", details: "export private key", risk: "high" }),
      true,
    );
  });

  it("returns true for DoS-adjacent / flooding behavior", () => {
    assert.equal(
      isHardStopAction({ action: "Flood target", target: "10.0.0.1", details: "send 10000 requests per second", risk: "high" }),
      true,
    );
    assert.equal(
      isHardStopAction({ action: "DoS attack", target: "example.com", details: "denial of service", risk: "high" }),
      true,
    );
  });

  it("returns true for code/shell execution on a target", () => {
    assert.equal(
      isHardStopAction({ action: "Run shell", target: "10.0.0.1", details: "execute bash -c rm -rf /", risk: "high" }),
      true,
    );
    assert.equal(
      isHardStopAction({ action: "RCE", target: "example.com", details: "remote code execution via command injection", risk: "high" }),
      true,
    );
    assert.equal(
      isHardStopAction({ action: "PowerShell", target: "win-host", details: "run powershell script", risk: "medium" }),
      true,
    );
  });

  it("returns true for report submission", () => {
    assert.equal(
      isHardStopAction({ action: "Submit report", target: "portal", details: "file report submission", risk: "low" }),
      true,
    );
    assert.equal(
      isHardStopAction({ action: "Send report", target: "email", details: "send report to regulator", risk: "medium" }),
      true,
    );
  });

  it("hard stops override autonomy ON — returns ask semantics even when enabled", () => {
    // With autonomy ON (not represented in this pure function, but the classifier
    // must still flag hard stops so the caller treats them as ask).
    const autonomousOn = true;
    const hardStopCases = [
      { action: "Scope change", target: "x", details: "add out-of-scope asset", risk: "low" },
      { action: "Extract SSN", target: "db", details: "pii extraction", risk: "high" },
      { action: "DoS flood", target: "victim", details: "flooding requests", risk: "high" },
      { action: "Shell exec", target: "host", details: "run bash -c", risk: "high" },
      { action: "Submit report", target: "portal", details: "file report", risk: "low" },
    ];
    for (const c of hardStopCases) {
      assert.equal(isHardStopAction(c), true, `hard stop not detected: ${c.action}`);
      // The caller must treat this as `ask` even when autonomousOn === true.
      assert.equal(autonomousOn && isHardStopAction(c), true, `hard stop should override autonomy ON: ${c.action}`);
    }
  });
});
