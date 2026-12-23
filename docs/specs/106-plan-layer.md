# 106 · «План» DOM layer, live announcements, keyboard

Issue #106 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes; the personal ×2 timers below are spec D209/D224, implemented in the room.

## Goal
A whole match is playable with the keyboard only and with a screen reader (VoiceOver, TalkBack, NVDA) through the always-mounted «План» DOM layer, in any animation mode and any layout; the live regions announce turns, rent, auctions and the player's own decisions.

## Context
- Spec §13 «Доступність», D209 (screen reader or «План» → personal step timer and reserve ×2 automatically, badge visible to all; Enter = main action, Space = control under focus), D224 (×2 does not stack with tempos: the larger value), Р6-К6 (accessible diorama after MVP; «План» in MVP).
- UX v2 §7.1 (six landmarks in focus order: Дії, Стан партії, Гравці, Поле, Моє майно, Журнал), §7.2 (live announcement table and levels), §7.3 (keys by `KeyboardEvent.code`, focus rules), §7.4 (time), §2 «Фокус і введення».
- texts-v1 §7 (one cell template `ui.a11y.cell`, `ui.a11y.kind.*`), §4.12 (timeout toasts), §4.14 (reject texts).
- ADR 0007 (spike #10): patterns that already work (landmarks with `<h2>` + `aria-labelledby`, roving tabindex on cells, `aria-disabled`, one polite + one assertive region with new child nodes, `<dialog>` cell card, Pixi `AccessibilitySystem` removed) and open findings F3, F5, F7, F8. #139: real VoiceOver/TalkBack check of the spike (devices from #7).
- Code: `packages/client/src/plan/` (`cellLabel.ts`, `planLayer.ts`), `match/*` (cards and panels the landmarks mirror), #66 room `personalSlow` flag (wired, always false), `packages/protocol/src/client.ts`, `server.ts`.

## Decisions
1. **React layer** (прийнято за дорученням Pasha): port `planLayer.ts` to React components in `packages/client/src/plan/` (`PlanLayer`, one component per landmark), mounted beside the canvas in every layout (#103–#105). Stable `key`s for every row (ADR 0007 F1). The canvas wrapper stays `aria-hidden="true"`. Visually: hidden when the diorama is shown (`clip`/`sr-only` style that keeps it in the accessibility tree and focusable — focused items become visible as a highlighted list overlay), full screen when the player opens «План».
2. **Landmarks** (UX v2 §7.1): Дії (main action, «Будувати», «Обмін», «Завершити хід», current decision card and queue), Стан партії (clock, round, global event, own place by capital), Гравці (per player: nick, role, cash, capital, «Запас», state; buttons «Майно гравця», «Обмін»), Поле (32 cells by `cellA11yLabel`; Enter opens the cell card with its actions), Моє майно (groups with level/mortgage/redeem/sell buttons — the build basket and trade work fully from lists), Журнал (all events as text, newest first). Amounts through the locale number formatter.
3. **Open spike findings** (прийнято за дорученням Pasha):
   - F3 Enter: keep the spike rule — Enter on an enabled control = that control; Enter elsewhere (or on a disabled control) = main action; never while a modal card is open. Space = only the control under focus. ✎ 22.12 (spec §25 З10): Enter on a disabled control is the main action only inside the action bar; on any other disabled control it does nothing.
   - F5 double numbering: the field drops list semantics (`role="group"` with `aria-label` «Поле», cells as buttons), so screen readers do not add «1 of 32» to a label that starts with the cell index 0–31.
   - F7: live regions move after the Журнал landmark in the DOM.
   - F8: at «Твій хід» focus moves to the main action only if focus is on `<body>` or inside the Дії landmark; otherwise it stays and the assertive announcement «Твій хід. {sec} секунд» tells the player (UX v2 §7.3: others' events never take focus).
4. **Announcements** (UX v2 §7.2): one module `plan/announce.ts` maps projected domain events (#151) and timer ticks to messages with level `assertive` (own turn, own debt, auction start, incoming trade, 10 s and 5 s left of own timer) or `polite` (roll and move, rent, event card, role toast, bids at most once per 2 s, connection). Messages from texts-v1 keys only; nicks are not declined (D172). Queue: at most one message per 500 ms per region; older polite messages are dropped when ≥3 wait.
5. **Keyboard** (UX v2 §7.3): Tab order = landmark order; `KeyB` «Будувати», `KeyT` «Обмін», Esc closes card/sheet/tooltip; arrows move between cells (roving) and between bid steps on the auction card; single-key shortcuts off via Settings and never inside inputs (WCAG 2.1.4). Decision cards take focus when they open and return it on close.
6. **Personal ×2 timers** (D209, D224) (протокол, extra care; `PROTOCOL_VERSION` bump) **(прийнято за дорученням Pasha)**: a screen reader cannot be detected on the web, so the trigger is explicit and automatic at once: the client sends `{ type: 'a11yTempo' }` (Zod, no payload) when the player opens «План» in a match, or at join when Settings → Доступність → «Я користуюсь скрінрідером» or «План за замовчуванням» is on. The room sets the seat's `personalSlow = true` for the rest of the match (sticky; effective from the next step timer), persists it in `RoomSnapshot` (#63), and the projection shows `seats[i].slow = true`; every client renders the badge (texts-v1 key; the PR adds UK + EN if missing). ×2 applies to the step timer and the reserve only, not the bank, and takes the larger value against «Спокійний»/«Навчальний темп» (D224) — this is #66's existing hook.
7. **Two new Settings rows** in Доступність: «Я користуюсь скрінрідером» (default off) and the existing «План за замовчуванням». Copy added to texts-v1 first if missing.

## Acceptance criteria
- [ ] Keyboard-only e2e (Playwright, no mouse API calls): a full solo match against 3 bots with «Без таймерів» from «Кинути» to results, including one purchase, one auction bid, one build, one trade offer, one mortgage and paying a debt.
- [ ] Virtual screen reader tests (`@guidepup/virtual-screen-reader`, as in ADR 0007): landmark and heading order; each landmark's content for a fixture state; the cell labels match texts-v1 §7 examples in UK and EN; field has no list semantics.
- [ ] Announcements: unit tests for every row of UX v2 §7.2 (level and text from a domain event fixture); bid announcements throttled to 1 per 2 s; repeated identical text announced again.
- [ ] Focus: opening a decision card focuses it, closing returns focus; others' events never move focus; F8 rule tested both ways.
- [ ] Single-key shortcuts disabled in Settings do nothing; never fire in an input.
- [ ] `a11yTempo`: Zod schema test; room test — step timer and reserve ×2 from the next step, bank unchanged, max with «Спокійний темп» (no ×4), flag survives a recovery from snapshot, projection shows `slow` to all viewers including spectators.
- [ ] Canvas and Pixi: accessibility tree snapshot contains no canvas/image node and no Pixi button on emulated iPhone 13 and Pixel 7 (ADR 0007 F2 kept).
- [ ] Real screen readers: a checklist file `docs/a11y/plan-manual-check.md` with steps for VoiceOver macOS/iOS and TalkBack; filled when devices exist (#139). It is evidence for #108, not a blocker for this PR.

## Must not change
- Engine; timers other than the D209 flag; motion; the visual layouts of #103–#105.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/protocol test && pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Risks
- A sighted player could open «План» once to get ×2 in a league match. Accepted: D209 makes it automatic, the badge is public, and ×2 does not touch the bank or the clock, so the match length barely changes.
- Live-region floods in fast bot turns: the 500 ms queue and dropping stale polite messages keep it readable; tune in #108's manual check.

## Depends on
#103 (layout hook), #139 for the real-device evidence.
