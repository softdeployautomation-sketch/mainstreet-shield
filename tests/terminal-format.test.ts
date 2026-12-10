import { test } from "node:test";
import * as assert from "node:assert";
import { formatPrompt, normalizeToolOutput } from "@/lib/terminal/format";

// ============================================================
// P1 — formatPrompt embeds the actual cwd
// ============================================================

test("P1 — formatPrompt includes cwd, user and host", () => {
  const prompt = formatPrompt("/opt/mainstreet-shield", {
    user: "root",
    host: "mainstreet-shield",
  });
  assert.strictEqual(
    prompt,
    "root@mainstreet-shield:/opt/mainstreet-shield$ ",
    "prompt should look like root@host:/cwd$ ",
  );

  // Defaults must still include the cwd.
  const fallback = formatPrompt("/tmp/work");
  assert.ok(fallback.includes("/tmp/work"), "default prompt should include cwd");
  assert.ok(fallback.trimEnd().endsWith("$"), "prompt should end with $");
  console.log("ok P1 - formatPrompt includes cwd");
});

// ============================================================
// N1 — plain text passes through unchanged
// ============================================================

test("N1 — normalizeToolOutput passes plain text through", () => {
  assert.strictEqual(normalizeToolOutput("hello world"), "hello world");
  assert.strictEqual(
    normalizeToolOutput("line1\nline2"),
    "line1\nline2",
  );
  console.log("ok N1 - plain text unchanged");
});

// ============================================================
// N2 — object wrappers render only the result text
// ============================================================

test("N2 — object {query,result} renders only result", () => {
  const out = normalizeToolOutput({
    query: "ls -la",
    result: "total 0\nfile.txt",
  });
  assert.strictEqual(out, "total 0\nfile.txt");
  assert.ok(!out.includes("query"), "must not leak query key");
  assert.ok(!out.includes("result"), "must not leak wrapper JSON");
  console.log("ok N2 - object result extracted");
});

// ============================================================
// N3 — JSON-encoded string of a wrapper is parsed
// ============================================================

test("N3 — JSON-encoded string wrapper renders only content", () => {
  const encoded = JSON.stringify({ output: "command output", meta: 1 });
  const out = normalizeToolOutput(encoded);
  assert.strictEqual(out, "command output");
  assert.ok(!out.includes("meta"), "must not leak wrapper JSON");
  console.log("ok N3 - JSON string wrapper normalized");
});

// ============================================================
// N4 — arrays join their extracted text
// ============================================================

test("N4 — arrays join text parts", () => {
  const out = normalizeToolOutput([
    { content: "first" },
    { content: "second" },
  ]);
  assert.strictEqual(out, "first\nsecond");
  console.log("ok N4 - array contents joined");
});

// ============================================================
// N5 — malformed JSON string is left as-is
// ============================================================

test("N5 — malformed JSON-looking string is preserved", () => {
  const raw = "{not valid json";
  assert.strictEqual(normalizeToolOutput(raw), raw);
  console.log("ok N5 - malformed JSON preserved");
});
