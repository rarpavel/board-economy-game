# 93 · Hub scene, «Грати» sheet, waiting room, role pick, results with rematch

Issue #93 (stage C). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
The shell around a match in final look: hub scene with «Грати», the «Грати» sheet («Проти ботів» first, then «З друзями»), waiting room, role pick, results, and a one-tap rematch with the counter «3 з 4 готові · 0:20», then bots.

## Context
- Spec §13 «Екрани» (hub → sheet → waiting room → role pick → match → results), §12 «Друзі» (D31: rematch counter, then bots), «Кімната» (D86, D87), «Налаштування кімнати» (D122), D243 (after an early surrender the remaining player is offered to finish against a substitute bot).
- UX v2 §3 «Хаб», «Карта екранів», «Що недоступно з гри»; §6.2 waiting room; §6.3 role pick; §6.10 results.
- Mockups: M01 hub, M02 «Грати» sheet, R01–R03 room and join by code, M10 role pick, M11 results, DH1–DH3 hub desktop/tablet (stage D layouts), K01–K04 end of match. Missing screens C14 «дограти проти бота», C19 «Реванш разом» (missing-screens.md) are composed from the components of #92.
- texts-v1 §4.10 (roles with example and «Проста»), §4.13 (tempos, `{room.realMin}`), §10 `rematch` event.
- Code: `packages/client/src/screens/Home.tsx`, `WaitingRoom.tsx`, `match/Results.tsx`, `app/App.tsx`; server `lobby.ts`, `match-room.ts` (lobby with code, host commands `kick`/`start`), #68 room settings, #67 substitute bot.

## Decisions
1. **Hub scope in stage C** (прийнято за дорученням Pasha): hub = diorama of the player's room skin (static camera, idle animations by #89 modes) + «Грати» (64 pt) + «Налаштування» icon. «Друзі», «Скіни», «Профіль» icons are not rendered until their screens land in stage D (#116); a dead or «скоро» icon is worse than none. A minimal Settings screen ships here with the rows other stage C issues need: language, sound (#91), animations (#89), «Кидок лише тапом», hints on/off, auto end of turn, bot level (#97), «Як грати» (glossary, D64) — UX v2 §4.4 order and texts.
2. **«Грати» sheet**: «Проти ботів» (seats 2–5, «Без таймерів», «Спокійний темп», limit — the #68 settings in a compact form, starts at once) then «З друзями» («Створити кімнату», «Ввести код»). The last choice is remembered (device storage).
3. **Waiting room and role pick**: final look of the grey screens with #68 settings, newcomer badge, «Навчальний темп» plate, 4 rule cards for a newcomer (content from #95), «Поле від: {nick}» badge; role pick with two character cards, «Проста» text badge, timer, «Чекаємо інших», conflict toast.
4. **Rematch protocol** (протокол, extra care; `PROTOCOL_VERSION` bump) (прийнято за дорученням Pasha): after `MATCH_ENDED` the match room stays open 60 s for results. Client message `{ type: 'rematch' }` (Zod, token bucket). The first `rematch` starts a 20 s window; the server broadcasts `{ type: 'rematch', ready: SeatId[], of: number, deadline: number }` (of = humans still connected). When all humans are ready or the deadline passes with ≥1 ready, the server creates a new lobby with the ready humans, the same settings and the previous host (or the first ready human), fills other seats with bots (D31), starts it at once, and sends each ready client `{ type: 'rematchRoom', roomId }`; the client joins it with its session (#69). Not-ready humans just stay on results. Bot seats are not counted in `of`. Emits analytics `rematch` (`ready`, `of`, `started`) when #100 lands.
5. **«Дограти проти бота» (C14, D243)**: when the only other human surrendered or left before the XP threshold, the room sends a notice and the remaining player sees a card «Суперник вийшов: дограй проти бота, щоб партія зарахувалась» with one button «Грати далі». The leaver's seat is already a substitute bot (#67), so the card only explains; leaving still goes through the normal «Вийти» flow. The card text is new copy: the PR adds it to texts-v1.md (UK + EN) first. No engine change.
6. **Navigation**: Back/Esc goes up one level; leaving a match needs confirmation (D14); from a match only «?», sound, animations, accessibility, «Здатися», «Вийти» are reachable (UX v2 §3).

## Acceptance criteria
- [ ] Hub at 360×640: diorama, «Грати», Settings; first launch of a guest without matches goes to onboarding instead (#94 hook: a boolean `needsOnboarding` from the client state).
- [ ] Sheet: «Проти ботів» listed first; last choice remembered; solo start in one tap from the sheet.
- [ ] Settings screen rows of decision 1 persist on the device; screen reader reads switch states.
- [ ] Rematch: server tests — window opens on first ready, broadcast counts, all-ready starts at once, deadline with 1 of 3 ready starts with 1 human + bots, nobody ready → no room, disconnected humans not counted, message after the 60 s room close is rejected `WRONG_PHASE`; Zod schemas with tests; e2e: two browser contexts press «Реванш» and land in the same new match.
- [ ] Results screen K01–K04 look: capital count-up (from #88), places, «Роль: +N», «Реванш» with «{ready} з {of} готові · 0:{sec}», «На хаб»; first-game variant handled by #95.
- [ ] C14 card appears only in the D243 case (server notice) and closes with «Грати далі».
- [ ] Copy only from texts-v1; any missing key added to texts-v1.md first and named in the PR.
- [ ] Stage A/B e2e still pass.

## Must not change
- Engine; room settings rules of #68; substitute bot behaviour of #67.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/protocol test && pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Risks
- Rematch creates rooms from a finished room: the new room id must be routed to the same machine (#72 drain rules) — create it on the current machine, which is still serving.

## Depends on
#92, #68, #69 (sessions for the automatic join), #67.
