import { db } from "@/lib/db";

// ============================================================
// Types (public contract shape, companyId internal only)
// ============================================================

export type TerminalStatus = "running" | "exited";

export interface Terminal {
  id: string;
  userId: string;          // internal — not exposed to client
  companyId: string;       // internal — not exposed to client
  sessionId?: string | null;
  title: string;
  status: TerminalStatus;
  createdAt: string;       // ISO 8601
  lastActivityAt: string;  // ISO 8601
  cols: number;            // internal
  rows: number;            // internal
}

// Public-facing terminal (what routes return to the client)
export interface TerminalPublic {
  id: string;
  title: string;
  status: TerminalStatus;
  createdAt: string;
  lastActivityAt: string;
  sessionId?: string | null;
}

function toPublic(t: Terminal): TerminalPublic {
  return {
    id: t.id,
    title: t.title,
    status: t.status,
    createdAt: t.createdAt,
    lastActivityAt: t.lastActivityAt,
    sessionId: t.sessionId ?? null,
  };
}

// ============================================================
// Errors (typed; routes map to HTTP status codes)
// ============================================================

export class TerminalError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number = 500
  ) {
    super(message);
    this.name = "TerminalError";
  }
}

// ============================================================
// Backend adapter interface
// ============================================================

export interface TerminalBackend {
  create(ref: string, cwd: string | null): Promise<void>;
  writeInput(ref: string, data: string): Promise<void>;
  resize(ref: string, cols: number, rows: number): Promise<void>;
  destroy(ref: string): Promise<void>;
  readTail(ref: string): string;
  onOutput?(ref: string, handler: (chunk: string) => void): () => void;
}

// ============================================================
// Limits (per contract)
// ============================================================

const MAX_TERMINALS_PER_USER = 3;
const MAX_TERMINALS_PER_CHAT_SESSION = 1;
const IDLE_TTL_MS = 10 * 60 * 1000;      // 10 minutes idle
const HARD_CAP_MS = 60 * 60 * 1000;      // 60 minutes total
const MAX_OUTPUT_TAIL_BYTES = 64 * 1024; // 64 KB replay tail
const MAX_MEMORY_BUFFER_BYTES = 1024 * 1024; // 1 MB memory buffer
const CLEANUP_SWEEP_MS = 60 * 1000;      // 60 seconds
const MAX_TITLE_LEN = 80;

// ============================================================
// Internal entry
// ============================================================

interface TerminalEntry extends Terminal {
  backendRef: string;
  outputTail: string;
  memoryBuffer: string[];
  memoryBufferBytes: number;
  lastInputAtMs: number;
  createdAtMs: number;
}

// ============================================================
// Service
// ============================================================

export class TerminalService {
  private terminals = new Map<string, TerminalEntry>();
  private subscribers = new Map<string, Set<(chunk: string) => void>>();
  private exitSubscribers = new Map<string, Set<() => void>>();
  private outputUnsubs = new Map<string, () => void>();
  private backend: TerminalBackend;
  private cleanupTimer: ReturnType<typeof setInterval> | undefined;
  private createMutex = false;
  private createWaiters: Array<() => void> = [];

  constructor(backend: TerminalBackend) {
    this.backend = backend;
    this.startCleanupSweep();
  }

  // ----------------------------------------------------------
  // create — allocate a new terminal for a user (serialized to prevent race on max-3)
  // ----------------------------------------------------------
  async create(
    userId: string,
    companyId: string,
    opts: { title?: string; cwd?: string | null; sessionId?: string | null }
  ): Promise<TerminalPublic> {
    return this.createSerialized(async () => {
      let liveForUser = 0;
      for (const t of this.terminals.values()) {
        if (t.userId === userId && t.status === "running") liveForUser++;
      }
      if (liveForUser >= MAX_TERMINALS_PER_USER) {
      throw new TerminalError(
        "terminal_limit_reached",
        "Maximum 3 live terminals per user",
        409
      );
    }

    if (opts.sessionId) {
      for (const t of this.terminals.values()) {
        if (
          t.userId === userId &&
          t.sessionId === opts.sessionId &&
          t.sessionId !== null &&
          t.status === "running"
        ) {
          throw new TerminalError(
            "terminal_limit_reached",
            "Maximum 1 terminal per chat session",
            409
          );
        }
      }
    }

    const title = (opts.title ?? "Untitled terminal").slice(0, MAX_TITLE_LEN);
    if (title.length === 0) {
      throw new TerminalError("invalid_request", "title must not be empty", 400);
    }

    const id = this.generateId();
    const now = new Date().toISOString();
    const nowMs = Date.now();
    const backendRef = `mss-term-${id}`;

    try {
      await this.backend.create(backendRef, opts.cwd ?? null);
    } catch (err) {
      if (err instanceof TerminalError) throw err;
      throw new TerminalError("internal_error", "Failed to create backend terminal", 500);
    }

    const entry: TerminalEntry = {
      id,
      userId,
      companyId,
      sessionId: opts.sessionId ?? null,
      title,
      status: "running",
      createdAt: now,
      lastActivityAt: now,
      cols: 80,
      rows: 24,
      backendRef,
      outputTail: "",
      memoryBuffer: [],
      memoryBufferBytes: 0,
      lastInputAtMs: nowMs,
      createdAtMs: nowMs,
    };

    this.terminals.set(id, entry);

    const unsubOutput = this.backend.onOutput?.(backendRef, (chunk) => {
      this.emitOutput(id, chunk);
    });
    if (unsubOutput) this.outputUnsubs.set(id, unsubOutput);

    await this.audit("terminal.create", userId, true, {
      terminalId: id,
      companyId,
    });

    return toPublic(entry);
    });
  }

  private async createSerialized<T>(fn: () => Promise<T>): Promise<T> {
    await new Promise<void>((resolve) => {
      if (!this.createMutex) {
        this.createMutex = true;
        resolve();
      } else {
        this.createWaiters.push(resolve);
      }
    });
    try {
      return await fn();
    } finally {
      this.createMutex = false;
      const next = this.createWaiters.shift();
      if (next) next();
    }
  }

  list(userId: string): TerminalPublic[] {
    const result: TerminalPublic[] = [];
    for (const t of this.terminals.values()) {
      if (t.userId === userId && t.status === "running") {
        result.push(toPublic(t));
      }
    }
    return result;
  }

  getOwned(id: string, userId: string): Terminal | null {
    const t = this.terminals.get(id);
    if (!t) return null;
    if (t.userId !== userId) return null;
    return { ...t };
  }

  getPublicOwned(
    id: string,
    userId: string,
    companyId: string | null
  ): TerminalPublic | null {
    const t = this.terminals.get(id);
    if (!t) return null;
    if (t.userId !== userId) return null;
    if (t.companyId !== (companyId ?? "")) return null;
    return toPublic(t);
  }

  async delete(id: string, userId: string): Promise<void> {
    const t = this.terminals.get(id);
    if (!t) return;
    if (t.userId !== userId) {
      throw new TerminalError("terminal_not_found", "terminal not found", 404);
    }

    this.emitExit(id);
    this.outputUnsubs.get(id)?.();
    this.outputUnsubs.delete(id);

    try {
      await this.backend.destroy(t.backendRef);
    } catch {
      // best effort
    }

    this.subscribers.delete(id);
    this.exitSubscribers.delete(id);
    this.terminals.delete(id);

    await this.audit("terminal.delete", userId, true, {
      terminalId: id,
      closeReason: "user_deleted",
    });
  }

  async writeInput(
    id: string,
    userId: string,
    data: string
  ): Promise<void> {
    if (data.length === 0 || data.length > 8192) {
      throw new TerminalError(
        "invalid_request",
        "data must be 1–8192 bytes",
        400
      );
    }

    const t = this.terminals.get(id);
    if (!t) {
      throw new TerminalError("terminal_not_found", "terminal not found", 404);
    }
    if (t.userId !== userId) {
      throw new TerminalError("terminal_not_found", "terminal not found", 404);
    }
    if (t.status === "exited") {
      throw new TerminalError("terminal_exited", "terminal has exited", 409);
    }

    try {
      await this.backend.writeInput(t.backendRef, data);
    } catch (err) {
      if (err instanceof TerminalError) throw err;
      throw new TerminalError("internal_error", "failed to write input", 500);
    }

    t.lastInputAtMs = Date.now();
    t.lastActivityAt = new Date().toISOString();
  }

  async resize(
    id: string,
    userId: string,
    cols: number,
    rows: number
  ): Promise<void> {
    const t = this.terminals.get(id);
    if (!t) {
      throw new TerminalError("terminal_not_found", "terminal not found", 404);
    }
    if (t.userId !== userId) {
      throw new TerminalError("terminal_not_found", "terminal not found", 404);
    }
    if (t.status === "exited") {
      throw new TerminalError("terminal_exited", "terminal has exited", 409);
    }
    if (!(cols >= 20 && cols <= 300 && rows >= 5 && rows <= 100)) {
      throw new TerminalError(
        "invalid_request",
        "cols 20–300, rows 5–100",
        400
      );
    }

    try {
      await this.backend.resize(t.backendRef, cols, rows);
    } catch (err) {
      if (err instanceof TerminalError) throw err;
      throw new TerminalError("internal_error", "failed to resize", 500);
    }

    t.cols = cols;
    t.rows = rows;
    t.lastActivityAt = new Date().toISOString();
  }

  subscribe(
    id: string,
    userId: string,
    handler: (chunk: string) => void
  ): () => void {
    const t = this.terminals.get(id);
    if (!t) {
      throw new TerminalError("terminal_not_found", "terminal not found", 404);
    }
    if (t.userId !== userId) {
      throw new TerminalError("terminal_not_found", "terminal not found", 404);
    }

    let set = this.subscribers.get(id);
    if (!set) {
      set = new Set();
      this.subscribers.set(id, set);
    }
    set.add(handler);

    return () => {
      const s = this.subscribers.get(id);
      if (s) {
        s.delete(handler);
        if (s.size === 0) this.subscribers.delete(id);
      }
    };
  }

  subscribeExit(id: string, userId: string, handler: () => void): () => void {
    const t = this.terminals.get(id);
    if (!t) {
      throw new TerminalError("terminal_not_found", "terminal not found", 404);
    }
    if (t.userId !== userId) {
      throw new TerminalError("terminal_not_found", "terminal not found", 404);
    }

    let set = this.exitSubscribers.get(id);
    if (!set) {
      set = new Set();
      this.exitSubscribers.set(id, set);
    }
    set.add(handler);

    return () => {
      const s = this.exitSubscribers.get(id);
      if (s) {
        s.delete(handler);
        if (s.size === 0) this.exitSubscribers.delete(id);
      }
    };
  }

  emitExit(id: string): void {
    const set = this.exitSubscribers.get(id);
    if (!set) return;
    for (const handler of set) {
      try {
        handler();
      } catch {
        // isolated
      }
    }
  }

  emitOutput(id: string, chunk: string): void {
    const t = this.terminals.get(id);
    if (!t) return;

    t.memoryBuffer.push(chunk);
    t.memoryBufferBytes += Buffer.byteLength(chunk, "utf8");

    while (t.memoryBufferBytes > MAX_MEMORY_BUFFER_BYTES && t.memoryBuffer.length > 0) {
      const removed = t.memoryBuffer.shift()!;
      t.memoryBufferBytes -= Buffer.byteLength(removed, "utf8");
    }

    let tail = "";
    let tailBytes = 0;
    for (let i = t.memoryBuffer.length - 1; i >= 0; i--) {
      const ch = t.memoryBuffer[i];
      const chBytes = Buffer.byteLength(ch, "utf8");
      if (tailBytes + chBytes > MAX_OUTPUT_TAIL_BYTES) break;
      tail = ch + tail;
      tailBytes += chBytes;
    }
    t.outputTail = tail;

    t.lastActivityAt = new Date().toISOString();
    t.lastInputAtMs = Date.now();

    const set = this.subscribers.get(id);
    if (set) {
      for (const h of set) {
        try {
          h(chunk);
        } catch {
          // isolated
        }
      }
    }
  }

  readTail(id: string, userId: string): string {
    const t = this.terminals.get(id);
    if (!t) return "";
    if (t.userId !== userId) return "";
    return t.outputTail;
  }

  markExited(id: string, code?: number): void {
    const t = this.terminals.get(id);
    if (!t) return;
    t.status = "exited";
    t.lastActivityAt = new Date().toISOString();
    t.lastInputAtMs = Date.now();
    this.emitExit(id);
  }

  async shutdown(): Promise<void> {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = undefined;
    }

    const ids = Array.from(this.terminals.keys());
    for (const id of ids) {
      const t = this.terminals.get(id);
      if (!t) continue;
      this.outputUnsubs.get(id)?.();
      try {
        await this.backend.destroy(t.backendRef);
      } catch {
        // best effort
      }
      this.subscribers.delete(id);
      this.exitSubscribers.delete(id);
      this.terminals.delete(id);
    }
    this.outputUnsubs.clear();
  }

  private startCleanupSweep(): void {
    this.cleanupTimer = setInterval(() => {
      this.runCleanupSweep();
    }, CLEANUP_SWEEP_MS);
    if (this.cleanupTimer.unref) this.cleanupTimer.unref();
  }

  private runCleanupSweep(): void {
    const now = Date.now();
    const idleCutoff = now - IDLE_TTL_MS;
    const hardCapCutoff = now - HARD_CAP_MS;

    for (const [id, t] of this.terminals.entries()) {
      let reason: string | null = null;

      if (t.createdAtMs < hardCapCutoff) {
        reason = "hard_cap_60min";
      } else if (t.lastInputAtMs < idleCutoff) {
        reason = "idle_ttl_10min";
      }

      if (reason) {
        void this.expire(id, t, reason);
      }
    }
  }

  private async expire(
    id: string,
    t: TerminalEntry,
    reason: string
  ): Promise<void> {
    if (t.status === "exited") return;
    t.status = "exited";
    t.lastActivityAt = new Date().toISOString();

    this.emitExit(id);
    this.outputUnsubs.get(id)?.();
    this.outputUnsubs.delete(id);

    try {
      await this.backend.destroy(t.backendRef);
    } catch {
      // best effort
    }

    this.subscribers.delete(id);
    this.exitSubscribers.delete(id);
    this.terminals.delete(id);

    await this.audit("terminal.expire", t.userId, true, {
      terminalId: id,
      closeReason: reason,
    });
  }

  private async audit(
    action: string,
    actor: string,
    ok: boolean,
    detail: Record<string, unknown>
  ): Promise<void> {
    try {
      await db.infraActionLog.create({
        data: {
          action,
          actor,
          ok,
          detail: JSON.stringify(detail),
        },
      });
    } catch {
      // Audit must never break terminal operations
    }
  }

  private generateId(): string {
    return (
      "term_" +
      Array.from(crypto.getRandomValues(new Uint8Array(12)))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
    );
  }
}

export function createTerminalService(backend: TerminalBackend): TerminalService {
  return new TerminalService(backend);
}