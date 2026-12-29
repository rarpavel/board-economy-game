# 97 · Bot ladder after «Перша гра» and room bot level

Issue #97 (stage C). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
The bot level of a player's solo matches follows their results (a win moves one step up, two losses in a row move one step down), can be locked in Settings, and rooms with several humans use the weakest human's level.

## Context
- Spec §12 «Боти» (Р4-К4, D120: only solo matches with bots count; several humans → the weakest human's level), §3 «Стани гравця», D156 (finished match = reached results, also bankrupt or surrendered; leaving does not count).
- UX v2 §4.4 «Гра: Рівень ботів: авто за результатом / легкий / проміжний / середній».
- Code: `packages/server/src/room-bots.ts` (`roomBotLevel(humanLevels)` with `null` = easy, `createBot(level)`), `lobby.ts`, #69 users, #93 Settings screen, #95 preset (first game always easy).

## Decisions
1. **Storage** (DB, extra care) (прийнято за дорученням Pasha): user columns `bot_level text not null default 'easy'` (`easy | intermediate | medium`), `bot_level_lock text null` (same values), `bot_loss_streak smallint not null default 0` (migration).
2. **Effective level** = `bot_level_lock ?? bot_level`. Solo room: bots get the effective level, except the «Перша гра» preset (always easy, #95). Several humans: `roomBotLevel(effective levels of the humans)` (existing function, now with real values instead of `null`). Substitute bots of #67 keep their own rule.
3. **Ladder update** after a solo match with bots, when the human reached the results screen (D156): place 1 → `bot_level` one step up (cap medium; `expert` since spec §25 З900), streak 0; any other place → streak +1, and at 2 → one step down (floor easy), streak 0. The «Перша гра» counts (spec: «після «Першої гри» рівень змінюється за результатом»). Rooms with ≥2 humans, abandoned matches (`leave`) and matches with `SYS_NO_HUMANS` do not update the ladder. The update runs in the same transaction that records the match end (#62/#63 pattern), never in the engine.
4. **Lock**: Settings → «Рівень ботів» (`auto | easy | intermediate | medium`), `PUT /api/profile/bot-level { lock: Level | null }`; while locked the ladder still updates `bot_level` in the background, so unlocking returns to the current earned level (прийнято за дорученням Pasha).
5. **Visibility**: the «Проти ботів» sheet shows the level that will be used («Боти: проміжні»); room members see the room's bot level in the waiting room settings list (read-only).

## Acceptance criteria
- [ ] Pure function `nextLadder(state, place, players)` with a table test: win up, two losses down, caps, streak reset on win and on step.
- [ ] Server tests: solo match end updates the ladder; 2-human room does not; leave does not; «Перша гра» uses easy and updates after; locked level used for bots while `bot_level` keeps changing.
- [ ] `roomBotLevel` fed with effective levels: easy + medium humans → easy bots (existing D120 test extended).
- [ ] Settings row and endpoint with validation; the sheet and the waiting room show the level (texts: add the level names to texts-v1 if missing, UK/EN, and name them in the PR).
- [ ] Migration applied in tests; no engine import change.

## Must not change
- Bot behaviour per level (#98 calibrates numbers); engine.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test
```

## Depends on
#95, #69, #93 (Settings screen).
