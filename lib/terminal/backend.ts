import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { TerminalBackend, TerminalError } from "./service";
import { formatPrompt } from "./format";

const COMMAND_TIMEOUT_MS = 30_000;
const MAX_COMMAND_OUTPUT_BYTES = 256 * 1024;

const DEFAULT_CWD =
  process.env.MSS_TERMINAL_CWD && process.env.MSS_TERMINAL_CWD.trim()
    ? process.env.MSS_TERMINAL_CWD.trim()
    : process.cwd();

const PROMPT_USER =
  process.env.MSS_TERMINAL_USER?.trim() || process.env.USER?.trim() || "root";
const PROMPT_HOST = process.env.MSS_TERMINAL_HOST?.trim() || "mainstreet-shield";

interface SessionState {
  cwd: string;
  handler: ((chunk: string) => void) | null;
  child: ChildProcess | null;
  killedForOutputLimit: boolean;
  // Initial prompt held until the first output subscriber attaches, so a new
  // terminal always starts with only the backend prompt.
  prelude: string | null;
}

function promptFor(cwd: string): string {
  return formatPrompt(cwd, { user: PROMPT_USER, host: PROMPT_HOST });
}

function cleanEnv(): NodeJS.ProcessEnv {
  const keep = ["PATH", "HOME", "LANG", "LC_ALL", "TERM", "SHELL", "TMPDIR"];
  const env: Record<string, string> = { TERM: "xterm-256color" };
  for (const key of keep) {
    const value = process.env[key];
    if (value) env[key] = value;
  }
  return env as unknown as NodeJS.ProcessEnv;
}

function resolveCwd(base: string, raw: string): string {
  const target = raw.startsWith("/") ? raw : path.resolve(base, raw);
  const resolved = path.resolve(target);
  try {
    if (!fs.statSync(resolved).isDirectory()) {
      throw new Error("not a directory");
    }
  } catch {
    throw new TerminalError("invalid_request", "directory not found", 400);
  }
  return resolved;
}

export class LocalExecBackend implements TerminalBackend {
  private sessions = new Map<string, SessionState>();

  async create(ref: string, cwd: string | null): Promise<void> {
    const resolved = cwd ? resolveCwd(DEFAULT_CWD, cwd) : DEFAULT_CWD;
    this.sessions.set(ref, {
      cwd: resolved,
      handler: null,
      child: null,
      killedForOutputLimit: false,
      prelude: promptFor(resolved),
    });
  }

  onOutput(ref: string, handler: (chunk: string) => void): () => void {
    const state = this.sessions.get(ref);
    if (!state) return () => {};
    state.handler = handler;
    // Deliver the initial prompt once a subscriber exists.
    if (state.prelude !== null) {
      const prelude = state.prelude;
      state.prelude = null;
      try {
        handler(prelude);
      } catch {
        // never let a subscriber break command execution
      }
    }
    return () => {
      if (state.handler === handler) state.handler = null;
    };
  }

  async writeInput(ref: string, data: string): Promise<void> {
    const state = this.sessions.get(ref);
    if (!state) {
      throw new TerminalError("terminal_not_found", "terminal not found", 404);
    }

    const emit = (chunk: string) => {
      try {
        state.handler?.(chunk);
      } catch {
        // never let a subscriber break command execution
      }
    };

    const command = data.replace(/[\r\n]+$/, "");

    if (!command.trim()) {
      emit(`\r\n${promptFor(state.cwd)}`);
      return;
    }

    const cdMatch = command.match(/^\s*cd(?:\s+(.*))?\s*$/);
    if (cdMatch) {
      emit(`\r\n$ ${command}\r\n`);
      try {
        const rawTarget = (cdMatch[1] ?? "").trim();
        const next = rawTarget && rawTarget !== "~"
          ? resolveCwd(state.cwd, rawTarget)
          : resolveCwd(state.cwd, process.env.HOME ?? state.cwd);
        state.cwd = next;
        emit(`\r\n${promptFor(next)}`);
      } catch (err) {
        emit(`\r\n${err instanceof Error ? err.message : "cd failed"}\r\n`);
        emit(`\r\n${promptFor(state.cwd)}`);
      }
      return;
    }

    if (state.child) {
      emit("\r\n[a command is still running]\r\n");
      emit(`\r\n${promptFor(state.cwd)}`);
      return;
    }

    // Echo the manual command before running it (line-oriented console).
    emit(`\r\n$ ${command}\r\n`);

    const child = spawn("/bin/bash", ["-lc", command], {
      cwd: state.cwd,
      env: cleanEnv(),
      detached: true,
      stdio: ["ignore", "pipe", "pipe"] as const,
    }) as ChildProcess;

    state.child = child;
    state.killedForOutputLimit = false;
    let outputBytes = 0;
    let timedOut = false;

    const onChunk = (chunk: Buffer) => {
      if (state.killedForOutputLimit) return;
      outputBytes += chunk.byteLength;
      if (outputBytes > MAX_COMMAND_OUTPUT_BYTES) {
        state.killedForOutputLimit = true;
        emit("\r\n[output limit reached — command stopped]\r\n");
        try {
          if (child.pid) process.kill(-child.pid, "SIGKILL");
        } catch {
          child.kill("SIGKILL");
        }
        return;
      }
      emit(chunk.toString("utf8"));
    };

    child.stdout?.on("data", onChunk);
    child.stderr?.on("data", onChunk);

    const timer = setTimeout(() => {
      timedOut = true;
      emit(`\r\n[command timed out after ${COMMAND_TIMEOUT_MS / 1000}s]\r\n`);
      try {
        if (child.pid) process.kill(-child.pid, "SIGTERM");
        else child.kill("SIGTERM");
      } catch {
        // best effort
      }
      setTimeout(() => {
        try {
          if (child.pid) process.kill(-child.pid, "SIGKILL");
          else child.kill("SIGKILL");
        } catch {
          // best effort
        }
      }, 2000).unref();
    }, COMMAND_TIMEOUT_MS);

    child.on("close", (code, signal) => {
      clearTimeout(timer);
      state.child = null;
      // Non-zero exits, timeouts and signals are surfaced; exit 0 is silent.
      // A timeout/output-limit kill already emitted its own notice.
      if (!timedOut && !state.killedForOutputLimit) {
        if (signal) {
          emit(`\r\n[signal ${signal}]\r\n`);
        } else if (typeof code === "number" && code !== 0) {
          emit(`\r\n[exit ${code}]\r\n`);
        }
      }
      emit(`\r\n${promptFor(state.cwd)}`);
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      state.child = null;
      emit(`\r\n[spawn failed: ${err.message}]\r\n`);
      emit(`\r\n${promptFor(state.cwd)}`);
    });
  }

  async resize(_ref: string, _cols: number, _rows: number): Promise<void> {
    // The VPS-local exec backend is line-oriented; dimensions are tracked by
    // the client for display only.
  }

  async destroy(ref: string): Promise<void> {
    const state = this.sessions.get(ref);
    if (!state) return;
    const child = state.child;
    state.child = null;
    state.handler = null;
    this.sessions.delete(ref);
    if (child) {
      try {
        if (child.pid) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch {
        // best effort
      }
    }
  }

  readTail(_ref: string): string {
    return "";
  }
}

export function createLocalExecBackend(): LocalExecBackend {
  return new LocalExecBackend();
}
