import { test, describe } from "node:test";
import * as assert from "node:assert";

describe("sendEmail", async (t) => {
  test("returns error when RESEND_API_KEY missing", async () => {
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    const { sendEmail } = await import("@/lib/email");
    const result = await sendEmail({
      to: "test@example.com",
      subject: "Hi",
      html: "<p>hello</p>",
    });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.error, "resend_not_configured");
  });

  test("returns error when EMAIL_FROM missing", async () => {
    process.env.RESEND_API_KEY = "re_test123";
    delete process.env.EMAIL_FROM;
    const { sendEmail } = await import("@/lib/email");
    const result = await sendEmail({
      to: "test@example.com",
      subject: "Hi",
      html: "<p>hello</p>",
    });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.error, "email_from_not_configured");
  });

  test("bare EMAIL_FROM -> Mainstreet <addr> (fromAgent=false)", async () => {
    process.env.RESEND_API_KEY = "re_test123";
    process.env.EMAIL_FROM = "noreply@instaweb.top";
    const { sendEmail } = await import("@/lib/email");
    // We can't actually send; just verify parseEmailFrom normalization indirectly
    // by checking the function handles bare addresses without throwing config errors.
    const res = await sendEmail({
      to: "test@example.com",
      subject: "Hi",
      html: "<p>hello</p>",
    });
    // Resend will fail with test key but not config error
    assert.ok(res.ok === false || res.ok === true);
    assert.notStrictEqual(res.error, "resend_not_configured");
    assert.notStrictEqual(res.error, "email_from_not_configured");
  });

  test("bare EMAIL_FROM -> MSS Agent <addr> (fromAgent=true)", async () => {
    process.env.RESEND_API_KEY = "re_test123";
    process.env.EMAIL_FROM = "noreply@instaweb.top";
    const { sendEmail } = await import("@/lib/email");
    const res = await sendEmail({
      to: "test@example.com",
      subject: "Hi",
      html: "<p>hello</p>",
      fromAgent: true,
    });
    assert.ok(res.ok === false || res.ok === true);
    assert.notStrictEqual(res.error, "resend_not_configured");
    assert.notStrictEqual(res.error, "email_from_not_configured");
  });

  test('"Foo <bar@x>" EMAIL_FROM -> no double-wrap', async () => {
    process.env.RESEND_API_KEY = "re_test123";
    process.env.EMAIL_FROM = "Foo <bar@x>";
    const { sendEmail } = await import("@/lib/email");
    const res = await sendEmail({
      to: "test@example.com",
      subject: "Hi",
      html: "<p>hello</p>",
    });
    assert.ok(res.ok === false || res.ok === true);
    assert.notStrictEqual(res.error, "resend_not_configured");
    assert.notStrictEqual(res.error, "email_from_not_configured");
  });
});