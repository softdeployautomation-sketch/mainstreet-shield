# TASK 259 — Hide trailing "thinking" after a completed turn

## Reported bug
After a chat turn finishes, the answer is shown and then a collapsed `thinking`
card appears BELOW it (screenshot 2026-11-29 02.16.09). The model's final
reasoning arrives after the final answer, so the completed view trails off in a
confusing thinking card. User wants thinking kept where it already appears
(between/above runs) but NOT after the turn is done.

## Root cause
`createTurnAccumulator` appends blocks in arrival order. The model emits a final
reasoning/thinking block AFTER the last text block, so persisted turns end with
`… text, thinking`. DB sample (completed turn):
`["thinking","tool-call","thinking","text","thinking","tool-call","tool-call","thinking","text","thinking"]`
— the last block is `thinking`. The UI renders all blocks, so the completed
message shows the answer then a stray thinking card.

## Fix
Drop only the **trailing thinking run** of a completed turn (blocks after the
last non-thinking block). Interleaved thinking between tools/answers is kept.

Apply at all layers so both live and reloaded views agree:
1. `lib/clin/cline-session.ts` — trim before persisting when `status === "completed"` (covers both finalize paths).
2. `lib/clin/cline-session.ts` — trim when reading completed new-format rows (fixes already-stored rows like the screenshot).
3. `components/agent-chat.tsx` — trim in `toMessages()` for completed rows and in the live `done` handler (defense in depth / pre-reconcile flash).

## Verification
- [x] `npx tsc --noEmit` clean (exit 0).
- [ ] New completed turn persists with no trailing `thinking` block.
- [ ] Reload of an existing completed turn hides the trailing thinking card.
- [ ] Thinking cards that occur between tools/answers still render (collapsed).
- [ ] In-progress turns still show live thinking.
