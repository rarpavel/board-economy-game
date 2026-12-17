# 68 · Room settings: limit, tempos, «Без таймерів», solo pause

Issue #68 (stage B). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
Every host setting of spec §12 «Налаштування кімнати» can be set in the waiting room, validated by the server and shown to all members; «Навчальний темп» switches on by itself when a new player is in the room; «Без таймерів» and the solo pause work in matches without other people.

## Context
- Spec §12 «Налаштування кімнати» (D122) table, §3 «Спокійний темп», «Без таймерів», «Пауза в соло», «Навчальний темп», «Стани гравця» (D118); decisions Р4-К3, Р6-К4, Р6-К5, Р6-К7, D107, D143, D144, D194, D196, D205, D223, D224, D254.
- Texts: texts-v1 `ui.tempo.*` rows (names and descriptions, `{room.realMin}` honest duration, D254), `ui.banner.calmTempo`.
- Code: `packages/protocol/src/room.ts` (`CreateMatchOptions` has `seats`, `limitMin`, `stepSec`, `calmPace`; `HostCommand` has `kick`, `start`), `packages/server/src/deal.ts` (`matchSetup`, `defaultLimitMin`), `lobby.ts`, `match-room.ts`, `packages/client/src/screens/WaitingRoom.tsx`, #66 `RoomTiming`.
- Missing mockups B4 («Проти ботів» with «Без таймерів»), B5 («Продовжити?» after 3 min) are built grey **(прийнято за дорученням Pasha)**. B6 («хтось в оплаті») belongs to the shop (stage D/E) and is out of scope.

## Settings (server-validated, one schema `RoomSettingsInput` in protocol)
| Setting | Default | Bounds / rule |
| --- | --- | --- |
| `limitMin` | 40; 25 on 5 players | 15–90 |
| `stepSec` | 30 | 15–90 |
| `reserveSec` | 60 | 0–180 |
| `calmPace` | false | all timers ×2 by #66 |
| `learningPace` | auto (rule 1) | host can switch off or change any of its values (D143) |
| `noTimers` | false | only when the room has exactly one human (solo with bots); set by that player |
| `seats` | as created | 2–5; free seats go to bots (exists) |
Derived and shown, not set: bank (#66), auction 10 s / cap +10 / first 20 s (×2 calm; learning 15/25), real-time estimate `{room.realMin}` (D254). Skin choice is out of scope until a second skin exists (#84, #117) **(прийнято за дорученням Pasha)**.

## Rules
1. **«Навчальний темп» auto** (Р4-К3, D118, D143): when a member with 0 finished matches is in the waiting room, the room applies the learning values: limit 20 min (25 on 5 players), step 60 s, reserve 120 s, auction 15 s / cap 25 s, debt 60 s, trade 45 s, role pick 20 s for everyone, bank ×2, post-«Запас» 24 s. The host may switch it off or edit any value before the start; if the last new player leaves before the start, the host's own values come back. «New» needs the player's finished-match count, which comes from the guest identity (#69: `finishedMatches` on the user); until #69 lands every member counts as not new.
2. **«Без таймерів»** (Р6-К5, D224, D196): in a solo match the human's own timers are off (step, «Запас», debt, card, jail); bots keep their 2 s; the clock counts only bot turns and animations; the emergency limit does not apply. Inactivity: 3 min without an action → `{ type: 'notice', kind: 'stillThere' }` and the client shows «Продовжити?»; 10 min → solo pause (rule 3).
3. **Solo pause** (Р6-К4, D107, D194, D223): in a match with no other humans, the client reports `{ type: 'presence', state: 'background' | 'foreground' }` on `visibilitychange`; background (or a socket drop, D223) pauses the match: no timers, bots or clock; `matches.status = paused`. One pause lasts at most 30 min, all pauses together at most 60 min; past either, the room applies `SYS_NO_HUMANS` (results by capital). Foreground or rejoin resumes; decision timers restart with the full step (same rule as #64). Rooms with other humans never pause (D157/#67 apply there).
4. **Validation**: settings only before the start and only from the host (`NOT_HOST`, `WRONG_PHASE` as today); out-of-bounds values are rejected with `INVALID_MESSAGE`; `noTimers` with another human present is rejected.
5. **Lobby view**: the `lobby` message carries the effective settings, a `newcomer` badge per member (D132, the badge is visible to everyone), and whether learning values are on; members other than the host see them read-only.

## Decisions
- **Host command, not new room options** (прийнято за дорученням Pasha): `HostCommand` gains `{ type: 'settings', settings: Partial<RoomSettingsInput> }`; `CreateMatchOptions` keeps its optional fields as initial values. `presence`, `continue` (answer to «Продовжити?») are new client messages with Zod schemas and the token bucket. Protocol change, extra care, bump `PROTOCOL_VERSION`.
- **Pause time** is excluded from the emergency real time (#66 rule 8) and stored in `RoomSnapshot` (`pauseMsTotal`, `pauseStartedAt`) so a restart during a pause keeps the totals.

## Acceptance criteria
- [ ] Schema tests: every row's default and bounds; rejects out-of-range, non-integers, `noTimers` with 2 humans.
- [ ] Server tests: host-only and before-start only; learning values appear when a new member joins and go back to the host's values when they leave (D143); host edits survive a newcomer leaving if the host edited learning values explicitly (store host intent separately from the auto overlay).
- [ ] `matchSetup` builds `RoomSettings` + `RoomTiming` from the effective settings; a table test covers default / calm / learning / calm + learning / noTimers.
- [ ] «Без таймерів»: a solo room test where the human waits 2 min on a step and nothing times out; 3 min → `stillThere` notice; 10 min → paused; the clock did not advance while only the human was deciding.
- [ ] Solo pause: background → paused; 30 min single pause → `SYS_NO_HUMANS`; three pauses of 25 min → ends at 60 min total; foreground → resumes with full step; a 2-human room ignores `presence`.
- [ ] Grey client: waiting-room settings panel (host editable, others read-only) with texts-v1 names and the `{room.realMin}` estimate, newcomer badge, «Без таймерів» toggle in a solo room, «Продовжити?» card, pause/resume banner; e2e for host change seen by a second tab. Copy only from texts-v1; texts-v1 has no key for «Продовжити?» yet, so the PR adds `ui.solo.stillThere` (UK «Продовжити?» / EN «Still there?», the wording of spec D144) to texts-v1.md §4 and both i18n files, and says so in the description.

## Must not change
- Engine rules; `SYS_START.settings` fields (room-only values live in `RoomTiming`, #66).
- «Перша гра» preset (#95, stage C) and the bot ladder (#97).

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/protocol test && pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Risks
- `visibilitychange` is unreliable on some mobile browsers (iOS kills sockets in background): a drop in a solo match is treated as background (D223), so the outcome is the same.
- The newcomer state depends on #69; implement rule 1 behind the `finishedMatches` lookup so it works the day #69 merges.

## Depends on
#66; rule 1 uses #69 (guest identity). #67 for the multi-human side of disconnects.
