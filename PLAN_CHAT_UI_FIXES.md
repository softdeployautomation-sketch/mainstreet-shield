# Chat UI Fixes — Scope & Plan

## Reported Issues

### UI-1: Thinking card expanded by default
**Symptom:** The agent's `thinking` card renders EXPANDED on page load (image 1), showing INPUT/OUTPUT arrays. User wants it COLLAPSED by default (image 2), letting the user decide to expand.

**Root cause:** `agent-chat.tsx:857` passes `defaultOpen` (boolean, no value → `true`) to the thinking `ToolCard`. `ToolCard.tsx:15` defaults `defaultOpen = false`, but the explicit `defaultOpen` prop overrides it to `true`.

**Fix:** Remove `defaultOpen` from the thinking ToolCard invocation so it defaults to collapsed (`open=false`).

### UI-2: Actions/tools render above conversation
**Symptom:** Tool call/result cards and thinking cards render ABOVE the assistant's text response. Conversation flows downward but actions occupy the top, pushing content down and disorganizing the UI (especially after reload or network blips).

**Root cause:** `agent-chat.tsx:851-885` renders for each assistant message in this order:
1. Thinking card (line 856-858)
2. Tool cards (line 859-874)
3. Scan event cards (line 870-872)
4. Content/conversation div (line 875-883)

So actions always appear above the text response.

**Fix:** Reorder the rendering so content/conversation renders FIRST, then thinking/tools/scan events below it. This makes the conversation the visual anchor.

### UI-3: Chat disappears after page reload
**Symptom:** After reload, the chat conversation is gone. User has to find/reopen the session manually.

**Root cause:** `agent-chat.tsx:106-165` auto-loads session from `localStorage.getItem("mss_last_session")` on mount. But `mss_last_session` is only set in `send()` at line 569 (`localStorage.setItem("mss_last_session", newSessionId)`) when the `done` event returns a `sessionId`. If:
- The user reloads before the first `done` event fires, or
- The session was created but localStorage wasn't persisted yet, or
- Network blip interrupted the `done` event processing

…then `mss_last_session` is null/unset and no session auto-loads.

**Fix:** Set `mss_last_session` immediately in `switchSession()` and `newChat()` (when a session becomes active), not just on `done`. Also ensure sessions are ordered by `updatedAt` (backend already fixed via `@updatedAt` on `MssAgentSession`).

### UI-4: Streaming snippets appear until done
**Symptom:** During streaming, the agent shows "little messages" (partial thinking blocks) that appear incrementally, then "corrects" when done.

**Root cause:** SSE streaming pushes thinking chunks incrementally (lines 454-468). Each `thinking` event updates state, causing re-renders with partial accumulated text.

**Fix:** Buffer thinking during streaming and only render accumulated thinking once per assistant turn. Keep the streaming behavior for `content` (text response) but defer thinking display until the turn completes, or render thinking only when a meaningful threshold is reached.

---

## Implementation Plan

### Fix UI-1: Thinking collapsed by default
**File:** `components/agent-chat.tsx:857`
- Remove `defaultOpen` prop → `ToolCard` uses its internal default `open=false`
- Change: `<ToolCard toolName="thinking" input={msg.thinking} output={msg.thinking.join("\n")} defaultOpen />`
- To: `<ToolCard toolName="thinking" input={msg.thinking} output={msg.thinking.join("\n")} />`

### Fix UI-2: Conversation before actions
**File:** `components/agent-chat.tsx:851-885`
- Reorder: render content div first, then thinking/tools/scan events
- For assistant messages: content → thinking → tools → scan events
- For user messages: unchanged (content only)

### Fix UI-3: Chat persistence after reload
**File:** `components/agent-chat.tsx`
- `switchSession()` (line 196-233): Add `localStorage.setItem("mss_last_session", id)` after successful session switch
- `newChat()` (line 186-194): Clear `mss_last_session` when starting new chat
- Ensure `fetchSessions()` returns sessions ordered by `updatedAt DESC` (backend already fixed)
- Auto-load effect (line 106-165): If `mss_last_session` exists in localStorage and matches a session in the user's list, load it

### Fix UI-4: Buffer thinking during streaming
**File:** `components/agent-chat.tsx:340-565`
- Introduce `bufferedThinking: string[]` ref/state separate from `accumulatedThinking`
- During `thinking`/`content_start` events: push to `bufferedThinking` but don't re-render UI yet
- On `done` event: flush `bufferedThinking` to `accumulatedThinking` and render once
- This prevents incremental "snippet" flashes during streaming

---

## Priority Order

1. **UI-1** — Thinking collapsed by default (quick, high impact)
2. **UI-2** — Conversation before actions (layout fix)
3. **UI-3** — Chat persistence after reload (core UX)
4. **UI-4** — Buffer thinking snippets (polish)

---

## Verification Checklist

| # | Test | Expected Result |
|---|------|-----------------|
| V-1 | Load any chat with thinking | Thinking card is COLLAPSED (header only, chevron right) |
| V-2 | Click thinking card | It expands to show INPUT/OUTPUT |
| V-3 | Agent sends text + tool call | Text response appears ABOVE tool cards (conversation first) |
| V-4 | Reload page during active session | Same session auto-loads (not empty) |
| V-5 | Switch to different session, then reload | That session auto-loads on next visit |
| V-6 | Stream a long response | No flashing "snippet" thinking — thinking appears once at end, collapsed |

---

## Git State

No code changes yet — this is scope only. Per playbook: scope → plan → implement → `tsc --noEmit` → commit → wait for deploy confirmation.