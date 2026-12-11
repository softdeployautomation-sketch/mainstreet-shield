import { describe, it } from "node:test";
import * as assert from "node:assert";
import { buildDeepLink, approvalRequestEmail, autonomousActionEmail } from "../lib/email";

describe("buildDeepLink", () => {
  it("builds an absolute deep link with query params", () => {
    process.env.NEXTAUTH_URL = "https://mainstreetmint.sbs";
    const url = buildDeepLink("/dashboard/agent", {
      session: "sess_123",
      approval: "notif_456",
    });
    assert.strictEqual(
      url,
      "https://mainstreetmint.sbs/dashboard/agent?session=sess_123&approval=notif_456",
    );
  });

  it("falls back to localhost when NEXTAUTH_URL is unset", () => {
    delete process.env.NEXTAUTH_URL;
    const url = buildDeepLink("/dashboard/agent", { session: "sess_123" });
    assert.strictEqual(url, "http://localhost:3000/dashboard/agent?session=sess_123");
  });

  it("escapes special characters in params", () => {
    process.env.NEXTAUTH_URL = "https://mainstreetmint.sbs";
    const url = buildDeepLink("/dashboard/agent", { session: "sess with spaces" });
    assert.ok(url.includes("session=sess%20with%20spaces"));
  });
});

describe("approvalRequestEmail", () => {
  it("renders action, target, risk, details, and deep link", () => {
    const html = approvalRequestEmail({
      action: "Add asset to scope",
      target: "example.com",
      details: "User requested adding out-of-scope asset.",
      risk: "high",
      deepLink: "https://mainstreetmint.sbs/dashboard/agent?session=x&approval=y",
    });
    assert.ok(html.includes("Approval Required"));
    assert.ok(html.includes("Add asset to scope"));
    assert.ok(html.includes("example.com"));
    assert.ok(html.includes("high"));
    assert.ok(html.includes("session=x&amp;approval=y"));
  });
});

describe("autonomousActionEmail", () => {
  it("renders action, target, risk, details, and deep link", () => {
    const html = autonomousActionEmail({
      action: "Run nmap scan",
      target: "10.0.0.1",
      details: "Autonomous scan executed.",
      risk: "medium",
      deepLink: "https://mainstreetmint.sbs/dashboard/agent?session=x&approval=y",
    });
    assert.ok(html.includes("Autonomous Action Taken"));
    assert.ok(html.includes("Run nmap scan"));
    assert.ok(html.includes("10.0.0.1"));
    assert.ok(html.includes("medium"));
    assert.ok(html.includes("session=x&amp;approval=y"));
  });
});
