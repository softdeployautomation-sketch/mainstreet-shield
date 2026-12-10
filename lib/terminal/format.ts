// Pure, dependency-free helpers for terminal display.
// Kept free of Node imports so both the server backend and the client can use
// them (and so they are trivially unit-testable).

/**
 * Build the shell prompt shown in the terminal. The prompt includes the
 * current working directory so a new terminal always shows where it is.
 *
 * Example: `root@mainstreet-shield:/opt/mainstreet-shield$ `
 */
export function formatPrompt(
  cwd: string,
  options?: { user?: string; host?: string },
): string {
  const user = options?.user?.trim() || "root";
  const host = options?.host?.trim() || "mainstreet-shield";
  return `${user}@${host}:${cwd}$ `;
}

function extractText(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    const parts = value
      .map((item) => extractText(item))
      .filter((item): item is string => item !== null);
    return parts.join("\n");
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["result", "output", "content", "stdout", "stderr", "text", "message"]) {
      if (key in record) {
        const text = extractText(record[key]);
        if (text !== null) return text;
      }
    }
    return null;
  }
  if (value === null || value === undefined) return null;
  return String(value);
}

/**
 * Normalize mirrored agent tool output for terminal display.
 *
 * Agent tool results can arrive as a JSON object such as
 * `{ "query": "...", "result": "..." }` or as a JSON-encoded string of that
 * object. We render only the human-facing `result` / `output` / `content`
 * text, never the raw wrapper JSON. Plain text passes through unchanged.
 */
export function normalizeToolOutput(output: unknown): string {
  if (typeof output === "string") {
    const trimmed = output.trim();
    const looksLikeJson =
      (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
      (trimmed.startsWith("[") && trimmed.endsWith("]"));
    if (looksLikeJson) {
      try {
        return normalizeToolOutput(JSON.parse(trimmed));
      } catch {
        return output;
      }
    }
    return output;
  }

  const extracted = extractText(output);
  if (extracted !== null) return extracted;

  if (output === null || output === undefined) return "";
  try {
    return JSON.stringify(output, null, 2);
  } catch {
    return String(output);
  }
}
