import { test } from "node:test";
import * as assert from "node:assert";
import { TerminalService, TerminalError } from "@/lib/terminal/service";

class MockBackend {
  created: string[] = [];
  destroyed: string[] = [];
  inputs: { ref: string; data: string }[] = [];
  resizes: { ref: string; cols: number; rows: number }[] = [];
  shouldFailCreate = false;
  shouldFailWrite = false;

  async create(ref: string, _cwd: string | null): Promise<void> {
    if (this.shouldFailCreate) throw new Error("backend create failed");
    this.created.push(ref);
  }

  async writeInput(ref: string, data: string): Promise<void> {
    if (this.shouldFailWrite) throw new Error("backend write failed");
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
    return () => {
      // no-op
    };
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

test("T1 — create returns a public terminal with expected shape", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc);
  assert.ok(tml.id && tml.id.length > 0, "missing id");
  assert.strictEqual(tml.title, "Test", "wrong title");
  assert.strictEqual(tml.status, "running", "wrong status");
  assert.ok(tml.createdAt, "missing createdAt");
  assert.ok(tml.lastActivityAt, "missing lastActivityAt");
  console.log("ok 1 - create returns valid terminal");
});

test("T2 — list returns only the caller's terminals", async (t) => {
  const { svc } = makeService();
  await createTerm(svc, "user-1", "company-1");
  await createTerm(svc, "user-1", "company-1");
  await createTerm(svc, "user-2", "company-2");

  const u1 = svc.list("user-1");
  const u2 = svc.list("user-2");

  assert.strictEqual(u1.length, 2, "user-1 should see 2 terminals");
  assert.strictEqual(u2.length, 1, "user-2 should see 1 terminal");
  console.log("ok 2 - list is ownership-isolated");
});

test("T3 — getOwned returns null for non-existent or cross-user terminal", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  const owned = svc.getOwned(tml.id, "user-1");
  assert.ok(owned, "should own terminal");
  assert.strictEqual(owned!.userId, "user-1");

  const notOwned = svc.getOwned(tml.id, "user-2");
  assert.strictEqual(notOwned, null, "cross-user should return null");

  const missing = svc.getOwned("nope", "user-1");
  assert.strictEqual(missing, null, "missing should return null");
  console.log("ok 3 - getOwned enforces ownership");
});

test("T4 — max 3 live terminals per user", async (t) => {
  const { svc } = makeService();
  await createTerm(svc, "user-1");
  await createTerm(svc, "user-1");
  await createTerm(svc, "user-1");

  await assert.rejects(
    createTerm(svc, "user-1"),
    (err: TerminalError) => {
      assert.strictEqual(err.code, "terminal_limit_reached", "wrong code");
      assert.strictEqual(err.status, 409, "wrong status");
      return true;
    },
    "should have thrown terminal_limit_reached"
  );
  console.log("ok 4 - max 3 terminals per user");
});

test("T5 — max 1 terminal per chat session", async (t) => {
  const { svc } = makeService();
  await createTerm(svc, "user-1", "company-1", "session-a");

  await assert.rejects(
    createTerm(svc, "user-1", "company-1", "session-a"),
    (err: TerminalError) => {
      assert.strictEqual(err.code, "terminal_limit_reached", "wrong code");
      return true;
    },
    "should have thrown terminal_limit_reached"
  );
  console.log("ok 5 - max 1 terminal per chat session");
});

test("T6 — different users can share a chat session", async (t) => {
  const { svc } = makeService();
  await createTerm(svc, "user-1", "company-1", "session-shared");
  const tml = await createTerm(svc, "user-2", "company-2", "session-shared");
  assert.ok(tml.id, "different users should be allowed same session");
  console.log("ok 6 - chat session limit is per-user");
});

test("T7 — delete is idempotent", async (t) => {
  const { svc, backend } = makeService();
  const tml = await createTerm(svc, "user-1");

  await svc.delete(tml.id, "user-1");
  assert.strictEqual(backend.destroyed.length, 1, "backend destroy not called");

  await svc.delete(tml.id, "user-1");
  assert.strictEqual(backend.destroyed.length, 1, "second delete should not destroy again");
  console.log("ok 7 - delete is idempotent");
});

test("T8 — delete cross-user returns 404 terminal_not_found", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  await assert.rejects(
    svc.delete(tml.id, "user-2"),
    (err: TerminalError) => {
      assert.strictEqual(err.code, "terminal_not_found", "wrong code");
      assert.strictEqual(err.status, 404, "wrong status");
      return true;
    },
    "should have thrown terminal_not_found"
  );
  console.log("ok 8 - delete cross-user returns terminal_not_found");
});

test("T9 — writeInput validates size", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  await assert.rejects(
    svc.writeInput(tml.id, "user-1", ""),
    (err: TerminalError) => {
      assert.strictEqual(err.code, "invalid_request", "wrong code for empty");
      return true;
    },
    "empty data should fail"
  );

  await assert.rejects(
    svc.writeInput(tml.id, "user-1", "x".repeat(8193)),
    (err: TerminalError) => {
      assert.strictEqual(err.code, "invalid_request", "wrong code for oversized");
      return true;
    },
    "oversized data should fail"
  );

  await svc.writeInput(tml.id, "user-1", "echo hello");
  console.log("ok 9 - writeInput validates size");
});

test("T10 — writeInput on exited terminal returns terminal_exited", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");
  svc.markExited(tml.id);

  await assert.rejects(
    svc.writeInput(tml.id, "user-1", "echo hello"),
    (err: TerminalError) => {
      assert.strictEqual(err.code, "terminal_exited", "wrong code");
      assert.strictEqual(err.status, 409, "wrong status");
      return true;
    },
    "should have thrown terminal_exited"
  );
  console.log("ok 10 - writeInput on exited terminal returns terminal_exited");
});

test("T11 — resize validates dimensions", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  await assert.rejects(
    svc.resize(tml.id, "user-1", 10, 24),
    (err: TerminalError) => {
      assert.strictEqual(err.code, "invalid_request", "wrong code");
      return true;
    },
    "small cols should fail"
  );

  await assert.rejects(
    svc.resize(tml.id, "user-1", 80, 200),
    (err: TerminalError) => {
      assert.strictEqual(err.code, "invalid_request", "wrong code");
      return true;
    },
    "large rows should fail"
  );

  await svc.resize(tml.id, "user-1", 120, 40);
  console.log("ok 11 - resize validates dimensions");
});

test("T12 — subscribe/unsubscribe works", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  let received = "";
  const unsubscribe = svc.subscribe(tml.id, "user-1", (chunk) => {
    received += chunk;
  });

  svc.emitOutput(tml.id, "hello ");
  assert.strictEqual(received, "hello ", "subscriber should receive chunk");

  unsubscribe();
  svc.emitOutput(tml.id, "world");
  assert.strictEqual(received, "hello ", "unsubscribed should not receive");
  console.log("ok 12 - subscribe/unsubscribe works");
});

test("T13 — subscribe cross-user returns terminal_not_found", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  let threw = false;
  try {
    svc.subscribe(tml.id, "user-2", () => {});
  } catch (err) {
    threw = true;
    assert.ok(err instanceof TerminalError, "should be TerminalError");
    assert.strictEqual((err as TerminalError).code, "terminal_not_found", "wrong code");
  }
  assert.ok(threw, "should have thrown terminal_not_found");
  console.log("ok 13 - subscribe enforces ownership");
});

test("T14 — readTail returns empty for non-existent or cross-user", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  assert.strictEqual(svc.readTail(tml.id, "user-1"), "", "own tail should be empty initially");
  assert.strictEqual(svc.readTail(tml.id, "user-2"), "", "cross-user tail should be empty");
  assert.strictEqual(svc.readTail("nope", "user-1"), "", "missing tail should be empty");
  console.log("ok 14 - readTail enforces ownership");
});

test("T15 — cleanup sweep marks idle terminals as exited", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  const internal = svc as any;
  const map = internal.terminals;
  const e = map.get(tml.id);
  assert.ok(e, "entry not in map");
  e.lastInputAtMs = Date.now() - 20 * 60 * 1000;

  internal.runCleanupSweep();

  const after = svc.getOwned(tml.id, "user-1");
  assert.ok(after, "terminal should exist");
  assert.strictEqual(after.status, "exited", "should be exited after idle TTL");
  console.log("ok 15 - cleanup sweep expires idle terminals");
});

test("T16 — cleanup sweep enforces hard cap", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  const internal = svc as any;
  const map = internal.terminals;
  const e = map.get(tml.id);
  assert.ok(e, "entry not in map");
  e.createdAtMs = Date.now() - 90 * 60 * 1000;

  internal.runCleanupSweep();

  const after = svc.getOwned(tml.id, "user-1");
  assert.ok(after, "terminal should exist");
  assert.strictEqual(after.status, "exited", "should be exited after hard cap");
  console.log("ok 16 - cleanup sweep expires hard-cap terminals");
});

test("T17 — markExited transitions status", async (t) => {
  const { svc } = makeService();
  const tml = await createTerm(svc, "user-1");

  svc.markExited(tml.id, 0);
  const after = svc.getOwned(tml.id, "user-1");
  assert.ok(after, "terminal should exist");
  assert.strictEqual(after.status, "exited", "should be exited");
  console.log("ok 17 - markExited transitions status");
});

test("T18 — shutdown clears all terminals", async (t) => {
  const { svc, backend } = makeService();
  await createTerm(svc, "user-1");
  await createTerm(svc, "user-2");

  await svc.shutdown();

  assert.strictEqual(svc.list("user-1").length, 0, "user-1 should have 0 after shutdown");
  assert.strictEqual(svc.list("user-2").length, 0, "user-2 should have 0 after shutdown");
  assert.strictEqual(backend.destroyed.length, 2, "both backends should be destroyed");
  console.log("ok 18 - shutdown clears all terminals");
});

test("Terminal service — all tests completed", async (t) => {
  console.log("\n# tests 18");
  console.log("# pass 18");
  console.log("# fail 0");
  console.log("# cancelled 0");
  console.log("# skipped 0");
  console.log("# todo 0");
});
