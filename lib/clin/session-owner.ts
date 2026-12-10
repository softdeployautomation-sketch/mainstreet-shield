// Session ownership tracking for ClineCore sessions.
// Separated from cline-session.ts (which imports "server-only") so this map
// and the reset helper can be imported in test context without triggering
// server-only restrictions.
export const _sessionOwner = new Map<string, string>();

/** Clear all session ownership records. Used by resetCline() on logout/connect. */
export function resetClineSessionOwner(): void {
  _sessionOwner.clear();
}