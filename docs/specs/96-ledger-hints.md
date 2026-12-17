# 96 · Ledger (16 concepts) and hints with an action button

Issue #96 (stage C). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
Each player has a ledger of 16 concepts. In any match, the first time a concept appears for that player, a one-line hint shows after the action (at most one per turn, 5 s budget), until the concept is learned. Hints for groups, building, mortgage and the fair carry an action button that opens a filled trade draft or build basket. The glossary of 20 terms is reachable from the match menu and Settings.

## Context
- Spec §13 «Навчання» (D16, D61, D62, D63, D68 ≤60 chars verb first, D117 buttons in any match until learned, D64 glossary), §3 timer start after forced animations and hints from the server table (D154: hint budget 5 s, at most one per turn), D165 (ledger merges from guest into account), D245 (L04 amount).
- texts-v1 §3 (table L01–L16: trigger, UK/EN text, button, «засвоєно» rule; L14 per role; L04 amount rule; L08 amount rule; initiation metric), §2 (glossary 20 terms with skin names and money examples).
- UX v2 §6.4 (hints: one per turn, 5 s budget, with action button), §6.12 (hint is the lowest card in the queue), §3 (glossary from the match menu «?»).
- Code: server `match-room.ts`, `room-timers` (#66), `room-bots.ts` (bot policies), client `match/TradePanel.tsx` (draft), `ManagePanel.tsx`, build basket, `events/eventQueue.ts`; protocol `events.ts`.

## Decisions
1. **Server-side ledger** (DB and protocol, extra care; `PROTOCOL_VERSION` bump) (прийнято за дорученням Pasha): table `user_ledger(user_id, concept char(3), shown smallint, done boolean, primary key (user_id, concept))` (migration). The room loads each human's ledger at match start. A pure function `hintFor(event, seat, ledger, view): Hint | null` in `packages/protocol/src/ledger.ts` (protocol may import engine types) implements the L01–L16 triggers; the room calls it after each applied action for every human seat. Why the room decides: the D154 timer start must include the 5 s hint budget, and only the server owns timers.
2. **Delivery**: a private message `{ type: 'hint', concept, params }` (Zod) to that client; the room delays that seat's next decision timer start by 5 s (D154) and allows one hint per seat per turn (D16); hints never show during an auction or own debt timer (D61: those explanations sit on the card itself at first appearance — L02, L09 texts are on-card, `has_button = false`).
3. **Learning rule** (D62, texts-v1 «Засвоєно» column): the room updates `shown` when it sends a hint and `done` when the seat's events meet the column's rule (1 buy, 1 bid, 2 shows, 1 full group, …); writes are batched per turn, off the action path (D123 pattern).
4. **Buttons** (D63, D245): L04 «Запропонувати: {nick} · {amount}» — the room computes `{amount}`: human target = nominal; bot target = the minimum its policy accepts from this seat (exported by `packages/bots` per level, e.g. easy from a newcomer 1.2× nominal, medium 1.45×), capped by the price ceiling; a bot that never sells for cash gets «Запропонувати: {nick} · обмін»; no viable target → no button. The client opens the trade draft with that property and amount filled. L06 and L11 «Будувати» open the basket filled with one level on the cheapest buildable cell of the new group (with the fair discount for L11). L08 «Моє майно» opens the manage panel with the texts-v1 cheapest property highlighted.
5. **Settings**: «Підказки» on/off (UX v2 §4.4) is stored on the device and sent with the join (`hints: boolean` in join options); off = the room sends no hints and adds no budget, except in the «Перша гра» preset (#95: mandatory).
6. **Guest → account**: the merge of D165 (union of `done`, max of `shown`) is part of #109; this issue only keeps the table keyed by `user_id`.
7. **Glossary** (D64): «?» in the match menu and Settings → «Як грати» open a list of the 20 terms of texts-v1 §2 with skin names (#84) and money examples; long press on a board element opens the tooltip of its term (button alternative: the «?» list, D172).

## Acceptance criteria
- [ ] `hintFor` unit tests: each L01–L16 trigger fires once on its first occurrence and not after `done`; at most one hint per seat per turn; none during auction or own debt; L14 per role (6 cases); L04 not shown when no third property owner can trade.
- [ ] Room tests: hint message only to that seat (spectator and other seats never receive it — projection test); timer start delayed by exactly 5 000 ms after a hint; `hints: false` → no messages and no delay; «Перша гра» ignores `hints: false`.
- [ ] DB tests: ledger load, batched `shown`/`done` updates, unknown user → empty ledger.
- [ ] L04 amount: human = nominal; easy bot from a newcomer = 1.2× nominal rounded per D1; capped by the ceiling; «обмін» variant (unit against the bots' exported minimums).
- [ ] Client: hint card at the bottom of the card queue, ≤60 chars per texts-v1, buttons open the filled draft / basket / manage panel (e2e for L04 and L06 on a scripted journal via the test room).
- [ ] Glossary reachable from the match menu and Settings; 20 terms with skin names; keyboard and screen reader operable.
- [ ] Copy only from texts-v1 §2, §3.

## Must not change
- Engine; bot decision logic (only the exported minimum-acceptance numbers are new exports).
- Timer values other than the D154 hint budget.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/protocol test && pnpm --filter @rollisle/bots test && pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Risks
- Initiation share (D63: <50% → tune the bot) is measured only with analytics (#100) and playtests (#102); this issue ships the events' hooks (`hint_shown`, `hint_action`) as no-ops until #100.

## Depends on
#95, #62 (DB), #69 (user id).
