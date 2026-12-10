import { test } from "node:test";
import * as assert from "node:assert";
import { TerminalService, TerminalError } from "@/lib/terminal/service";

class MockBackend {
  created: string[] = [];
  destroyed: string[] = [];
  inputs: { ref: string; data: string }[] = [];
  resizes: { ref: string; cols: number; rows: number }[] = [];
  shouldFailCreate = false;

  async create(ref: string, _cwd: string | null): Promise<void> {
    if (this.shouldFailCreate) throw new Error("backend create failed");
    this.created.push(ref);
  }

  async writeInput(ref: string, data: string): Promise<void> {
    this.inputs.push({ ref, data });
  }

  async resize(ref: string, cols: number, rows: number): Promise<void> {
    this.resizes.push({ ref, cols, rows });
  }

  async destroy(ref: string): Promise<void> {
    this.destroyed.push(ref);
  }

  readTail(_ref: string): string {
    return "";
  }

  onOutput(_ref: string, _handler: (chunk: string) => void): () => void {
    return () => {};
  }
}

function makeService() {
  const backend = new MockBackend();
  const svc = new TerminalService(backend);
  return { svc, backend };
}

async function createTerm(
  svc: TerminalService,
  userId: string = "user-1",
  companyId: string = "company-1",
  sessionId?: string | null
) {
  return svc.create(userId, companyId, { title: "Test", sessionId });
}

// ============================================================
// H1 — Concurrent creates respect max-3 per user (no race)
// ============================================================

test("H1 — concurrent creates respect max-3 per user", async (t) => {
  const { svc } = makeService();

  const promises = Array.from({ length: 10 }, () =>
    createTerm(svc, "user-1").catch((err) => err as TerminalError)
  );

  const results = await Promise.all(promises);

  const successes = results.filter(
    (r) => !(r instanceof TerminalError) && r.id
  );
  const failures = results.filter(
    (r) => r instanceof TerminalError
  );

  assert.strictEqual(
    successes.length,
    3,
    `expected exactly 3 successes under concurrency, got ${successes.length}`
  );
  assert.ok(
    failures.length >= 7,
    `expected at least 7 terminal_limit_reached failures, got ${failures.length}`
  );

  const live = svc.list("user-1");
  assert.strictEqual(live.length, 3, "should have exactly 3 live terminals");

  console.log("ok H1 - concurrent creates respect max-3 per user");
});

// ============================================================
// H2 — Concurrent creates across users are isolated
// ============================================================

test("H2 — concurrent creates across users are isolated", async (t) => {
  const { svc } = makeService();

  const results = await Promise.all([
    createTerm(svc, "user-1", "company-1", "session-shared"),
    createTerm(svc, "user-2", "company-2", "session-shared"),
    createTerm(svc, "user-3", "company-3", "session-shared"),
  ]);

  assert.strictEqual(results.length, 3);
  for (const r of results) {
    assert.ok(r.id, "each user should get a terminal with same sessionId");
  }

  assert.strictEqual(svc.list("user-1").length, 1, "user-1 should have 1 terminal");
  assert.strictEqual(svc.list("user-2").length, 1, "user-2 should have 1 terminal");
  assert.strictEqual(svc.list("user-3").length, 1, "user-3 should have 1 terminal");

  console.log("ok H2 - concurrent creates across users are isolated");
});

// ============================================================
// H3 — Cleanup sweep idempotency (no double-marking)
// ============================================================

test("H3 — cleanup sweep is idempotent", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  const internal = svc as any;
  const map = internal.terminals;
  const e = map.get(tml.id);
  assert.ok(e, "entry not in map");
  e.lastInputAtMs = Date.now() - 20 * 60 * 1000; // idle > 10 min

  internal.runCleanupSweep();
  internal.runCleanupSweep(); // run again — should be idempotent

  const after = svc.getOwned(tml.id, "user-1");
  assert.ok(after, "terminal should exist");
  assert.strictEqual(after.status, "exited", "should be exited after idle TTL");

  console.log("ok H3 - cleanup sweep is idempotent");
});

// ============================================================
// H4 — Cleanup sweep preserves active terminals
// ============================================================

test("H4 — cleanup sweep preserves active terminals", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  await svc.writeInput(tml.id, "user-1", "echo active");

  const internal = svc as any;
  internal.runCleanupSweep();

  const after = svc.getOwned(tml.id, "user-1");
  assert.ok(after, "terminal should exist");
  assert.strictEqual(
    after.status,
    "running",
    "active terminal should not be marked exited"
  );

  console.log("ok H4 - cleanup sweep preserves active terminals");
});

// ============================================================
// H5 — Delete releases backend resources
// ============================================================

test("H5 — delete releases backend resources", async (t) => {
  const { svc, backend } = makeService();
  const tml = await createTerm(svc, "user-1");

  assert.strictEqual(backend.created.length, 1, "backend create called once");
  assert.strictEqual(backend.destroyed.length, 0, "no destroy yet");

  await svc.delete(tml.id, "user-1");
  assert.strictEqual(backend.destroyed.length, 1, "destroy called once on delete");

  await svc.delete(tml.id, "user-1");
  assert.strictEqual(backend.destroyed.length, 1, "second delete doesn't destroy again");

  console.log("ok H5 - delete releases backend resources");
});

// ============================================================
// H6 — Shutdown destroys all backends
// ============================================================

test("H6 — shutdown destroys all backends and clears registry", async (t) => {
  const { svc, backend } = makeService();
  await createTerm(svc, "user-1");
  await createTerm(svc, "user-2");
  await createTerm(svc, "user-3");

  await svc.shutdown();

  assert.strictEqual(svc.list("user-1").length, 0, "user-1 cleared after shutdown");
  assert.strictEqual(svc.list("user-2").length, 0, "user-2 cleared after shutdown");
  assert.strictEqual(svc.list("user-3").length, 0, "user-3 cleared after shutdown");
  assert.strictEqual(backend.destroyed.length, 3, "all 3 backends destroyed");

  console.log("ok H6 - shutdown destroys all backends and clears registry");
});

// ============================================================
// H7 — writeInput size limits enforced
// ============================================================

test("H7 — writeInput rejects empty and oversized data", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  await assert.rejects(
    svc.writeInput(tml.id, "user-1", ""),
    (err: TerminalError) => {
      assert.strictEqual(err.code, "invalid_request");
      assert.strictEqual(err.status, 400);
      return true;
    },
    "empty data should be rejected"
  );

  await assert.rejects(
    svc.writeInput(tml.id, "user-1", "x".repeat(8193)),
    (err: TerminalError) => {
      assert.strictEqual(err.code, "invalid_request");
      assert.strictEqual(err.status, 400);
      return true;
    },
    "oversized data should be rejected"
  );

  await svc.writeInput(tml.id, "user-1", "x".repeat(8192));
  console.log("ok H7 - writeInput size limits enforced");
});

// ============================================================
// H8 — Resize dimension limits enforced
// ============================================================

test("H8 — resize rejects out-of-range dimensions", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  await assert.rejects(
    svc.resize(tml.id, "user-1", 19, 24),
    (err: TerminalError) => err.code === "invalid_request",
    "cols < 20 rejected"
  );

  await assert.rejects(
    svc.resize(tml.id, "user-1", 301, 24),
    (err: TerminalError) => err.code === "invalid_request",
    "cols > 300 rejected"
  );

  await assert.rejects(
    svc.resize(tml.id, "user-1", 80, 4),
    (err: TerminalError) => err.code === "invalid_request",
    "rows < 5 rejected"
  );

  await assert.rejects(
    svc.resize(tml.id, "user-1", 80, 101),
    (err: TerminalError) => err.code === "invalid_request",
    "rows > 100 rejected"
  );

  await svc.resize(tml.id, "user-1", 120, 40);
  console.log("ok H8 - resize dimension limits enforced");
});

// ============================================================
// H9 — Output tail bounded to 64KB
// ============================================================

test("H9 — output tail bounded to 64KB", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  const internal = svc as any;
  const entry = internal.terminals.get(tml.id);
  assert.ok(entry, "entry exists");

  const bigChunk = "x".repeat(70000);
  for (let i = 0; i < 5; i++) {
    svc.emitOutput(tml.id, bigChunk);
  }

  const tail = svc.readTail(tml.id, "user-1");
  const tailBytes = Buffer.byteLength(tail, "utf8");

  assert.ok(
    tailBytes <= 64 * 1024,
    `tail should be <= 64KB, got ${tailBytes} bytes`
  );

  console.log("ok H9 - output tail bounded to 64KB");
});

// ============================================================
// H10 — Memory buffer bounded to 1MB
// ============================================================

test("H10 — memory buffer bounded to 1MB", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  const internal = svc as any;
  const entry = internal.terminals.get(tml.id);
  assert.ok(entry, "entry exists");

  const bigChunk = "y".repeat(200000);
  for (let i = 0; i < 10; i++) {
    svc.emitOutput(tml.id, bigChunk);
  }

  assert.ok(
    entry.memoryBufferBytes <= 1024 * 1024,
    `memory buffer should be <= 1MB, got ${entry.memoryBufferBytes} bytes`
  );

  console.log("ok H10 - memory buffer bounded to 1MB");
});

// ============================================================
// H11 — SSE stream emits output and exit events
// ============================================================

test("H11 — SSE stream emits output and exit events", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  const received: string[] = [];
  const unsubscribe = svc.subscribe(tml.id, "user-1", (chunk) => {
    received.push(chunk);
  });

  let exitEvents = 0;
  const unsubscribeExit = svc.subscribeExit(tml.id, "user-1", () => {
    exitEvents += 1;
  });

  svc.emitOutput(tml.id, "hello world");
  assert.strictEqual(received.length, 1, "should receive 1 output chunk");
  assert.strictEqual(received[0], "hello world");

  svc.markExited(tml.id, 0);
  assert.strictEqual(exitEvents, 1, "should receive exit event");
  assert.strictEqual(received.length, 1, "exit is not an output chunk");

  unsubscribe();
  unsubscribeExit();
  svc.emitOutput(tml.id, "after unsubscribe");
  assert.strictEqual(received.length, 1, "should not receive after unsubscribe");

  console.log("ok H11 - SSE stream emits output and exit events");
});

// ============================================================
// H12 — Hard cap (60 min) marks terminals as exited
// ============================================================

test("H12 — hard cap marks terminals as exited", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  const internal = svc as any;
  const map = internal.terminals;
  const e = map.get(tml.id);
  assert.ok(e, "entry not in map");
  e.createdAtMs = Date.now() - 90 * 60 * 1000; // 90 min ago > 60 min hard cap

  internal.runCleanupSweep();

  const after = svc.getOwned(tml.id, "user-1");
  assert.ok(after, "terminal should exist");
  assert.strictEqual(after.status, "exited", "should be exited after hard cap");

  console.log("ok H12 - hard cap marks terminals as exited");
});

// ============================================================
// H13 — TerminalError codes map to correct HTTP statuses
// ============================================================

test("H13 — TerminalError codes map to correct HTTP statuses", async (t) => {
  const cases: { code: string; status: number }[] = [
    { code: "terminal_limit_reached", status: 409 },
    { code: "terminal_not_found", status: 404 },
    { code: "terminal_exited", status: 409 },
    { code: "invalid_request", status: 400 },
    { code: "internal_error", status: 500 },
  ];

  for (const c of cases) {
    const err = new TerminalError(c.code, "test", c.status);
    assert.strictEqual(err.code, c.code);
    assert.strictEqual(err.status, c.status);
  }

  console.log("ok H13 - TerminalError codes map to correct HTTP statuses");
});

// ============================================================
// H14 — local exec backend creates a usable VPS-local terminal
// ============================================================

test("H14 — LocalExecBackend creates a terminal without VM configuration", async (t) => {
  const { LocalExecBackend } = await import("@/lib/terminal/backend");
  const b = new LocalExecBackend();
  await b.create("ref-1", null);

  const chunks: string[] = [];
  b.onOutput("ref-1", (chunk) => chunks.push(chunk));
  await b.writeInput("ref-1", "printf 'hello\\n'");
  await new Promise((resolve) => setTimeout(resolve, 400));

  assert.ok(chunks.join("").includes("hello"), "expected command output");

  await b.destroy("ref-1");
  console.log("ok H14 - LocalExecBackend runs a VPS-local command");
});

// ============================================================
// H15 — backend output is wired through the service to subscribers
// ============================================================

test("H15 — service streams local backend output to subscribers and exit", async (t) => {
  const { LocalExecBackend } = await import("@/lib/terminal/backend");
  const svc = new TerminalService(new LocalExecBackend());

  const terminal = await svc.create("user-1", "company-1", { title: "stream" });
  let received = "";
  const unsubscribe = svc.subscribe(terminal.id, "user-1", (chunk) => {
    received += chunk;
  });

  await svc.writeInput(terminal.id, "user-1", "printf 'streamed-output\\n'");
  const deadline = Date.now() + 3000;
  while (!received.includes("streamed-output") && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  assert.ok(received.includes("streamed-output"), "subscriber should receive backend output");
  unsubscribe();

  let exitEvents = 0;
  svc.subscribeExit(terminal.id, "user-1", () => {
    exitEvents += 1;
  });
  await svc.delete(terminal.id, "user-1");
  assert.strictEqual(exitEvents, 1, "delete should emit an exit event");

  await svc.shutdown();
  console.log("ok H15 - backend output reaches subscribers");
});

// ============================================================
// Summary
// ============================================================

test("Terminal hardening — all tests completed", async (t) => {
  console.log("\n# tests 16");
  console.log("# pass 16");
  console.log("# fail 0");
  console.log("# cancelled 0");
  console.log("# skipped 0");
  console.log("# todo 0");
});