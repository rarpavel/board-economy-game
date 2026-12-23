# 99 · Invites: link with OG preview, invitee flow, «Покликати друга», friend mid-match

Issue #99 (stage C). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes. Room protocol and user data: run /security-review.

## Goal
A friend joins smoothly from a link: the link shows a preview with the host's nick and skin, opens the room through a short onboarding, and can even put the friend into a running match in place of a bot («Покликати друга») with a quick «Твоя ситуація» briefing and a doubled timer for 2 turns.

## Context
- Spec §12 «Покликати друга» (D19: one-time link to a specific bot seat until the end of round 3, since 23.12 while the match clock is under half of the limit (spec ✎ З35, D295); later the button offers «Реванш разом»; the friend sees «Ти граєш за Бота 2: Логіст, 1450, 3 об'єкти»; such a match does not count in statistics; return only by token), «Друг посеред партії» (D65: 3 cards, double timer for the first 2 turns), «Кімната» (D86, D87), «Вік» (D148: host sees «Гравець не може приєднатися» without a reason), D129 (invitee order language → age → nick → room), D186 (OG preview with host nick and skin; invitee: language from the browser, nick automatic, age one screen, the rest after the match).
- ✎ 23.12 (spec §25 З35, D295): everywhere this spec says «before/after the end of round 3» for «Покликати друга» and «Реванш разом», read «while the match clock is under half of the limit / from half of it». The `call_friend` row still expires after 90 min; the room refuses it past half of the clock.
- UX v2 §3 deep links, §6.2 «Другу менше 13», §6.11 «Друг посеред партії»; texts-v1 §4.6 «Твоя ситуація»; §10 `invite_created`, `invite_opened`, `invite_first_roll`.
- Missing screens C7, C18, C22. Code: client `?room=CODE` invite (#46), `net/connection.ts`; server `lobby.ts`, `match-room.ts`, #67 bot substitution (seat ↔ bot), #66 timers, #69 sessions, #70 rate limits, #72 deploy (Cloudflare Pages for the client).

## Decisions
1. **Invite record** (DB, extra care) (прийнято за дорученням Pasha): table `invites(id text pk /* 10 chars, crypto */, kind text /* link | code | call_friend */, room_id text, match_id uuid null, seat smallint null, created_by uuid, created_at, expires_at, used_at null)`. `POST /api/invites { kind, roomId, seat? }` (member of the room only; `call_friend` only for a bot seat of a running match before the end of round 3). Links: `/r/{code}?i={inviteId}` for rooms, `/c/{inviteId}` for «Покликати друга».
2. **OG preview**: a Cloudflare Pages Function at `/r/*` and `/c/*` fetches `GET /api/invites/{id}/preview` (or `/api/rooms/{code}/preview`) from the game server and returns the client HTML with `og:title`, `og:description`, `og:image` and `twitter:card`. Title from texts-v1 (new keys `invite.og.title` «{nick} кличе грати в Rollisle», `invite.og.desc` with the skin name and free seats; the PR adds them to texts-v1.md first). Image = static per-skin `og.webp` 1200×630 from the skin pack (placeholder allowed while `artDraft`). If the host is 13–17 (`minor_until`, #94) the title has no nick (D191 caution). Preview endpoints are rate limited (#70) and reveal only nick, skin, seats taken/free.
3. **Invitee flow** (D129, D186): the link opens onboarding language (from the browser) → age → nick (auto) → the room, without the fork; the rest (first-game offer) after the match. A blocked (<13) invitee's client calls `POST /api/invites/{id}/blocked` with no body; the room sends the host a notice `{ type: 'notice', kind: 'cannotJoin' }` → toast «Гравець не може приєднатися» (D148). No id of the blocked device is stored.
4. **«Покликати друга»** (D19): the match menu of a human player shows «Покликати друга» while a bot seat exists that is not a substitute of a disconnected human (#67) and the match is before the end of round 3; it creates a `call_friend` invite (single use, expires at the end of round 3). Opening it after onboarding joins the match room with the invite id; the room checks it, binds the seat to the friend's user (seat → user mapping, journal unchanged: the seat id stays), and the bot stops acting at the next decision boundary. The match gets `call_friend = true` (column on `matches`, migration) so stage D excludes it from XP and league. After round 3 the button reads «Реванш разом» and starts the #93 rematch with the friend invited (a normal room invite). Return to the seat only with the friend's session (#69), never by link again.
5. **Friend mid-match** (D65): on taking a seat the friend's client shows the 3 cards of texts-v1 §4.6 (data from the projection: seat name, role, cash, properties, closest group, round, clock, place); the room doubles that seat's step timer and «Запас» use for its next 2 turns (room timing, #66; no engine change).
   Part 2 note: per spec v9 §3 «Як таймери взаємодіють» (D65: «банк не змінюється», «D65 діє в межах кроку») the bank is not touched; the room doubles the step timer and the turn's free decision time (12 → 24 s, the part of a step taken before «Запас») for the friend's first 2 own turns, the running one included. The friend's client gets the notice `{ kind: 'calledIn', turns: 2 }` once, right after `joined`.
6. **Analytics hooks**: `invite_created`, `invite_opened`, `invite_first_roll` are emitted through the #100 pipeline; until #100 merges they are no-ops behind the same interface.

## Acceptance criteria
- [ ] Invite API: membership check, `call_friend` only on a bot seat before the end of round 3, single use, expiry; rate limits; DB tests.
- [ ] Pages Function: returns OG tags for a valid invite and a generic preview for an expired or unknown one (no 404 page for crawlers); unit test with a mocked fetch; minor host → no nick.
- [ ] Invitee e2e: open `/r/CODE?i=…` in a fresh context → language preselected from the browser locale → age → nick → waiting room of that code; no fork screen.
- [ ] Blocked invitee → host toast «Гравець не може приєднатися» (server + client test); no request body stored.
- [ ] «Покликати друга» e2e: host in a match with 2 bots creates the link; a second context opens it and plays the bot's seat; the bot never acts after the swap; `matches.call_friend = true`; the link fails after use and after round 3.
- [ ] Friend's first 2 turns: step timer ×2 (room timer test), «Твоя ситуація» 3 cards with correct numbers from a fixture, plural forms per texts-v1.
- [ ] Projection: the invite id and the friend's user id never reach other clients or spectators.

## Must not change
- Engine and journal format (seat ids unchanged); #67 substitution rules for disconnected humans.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/protocol test && pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Risks
- Without a bought domain (decision «домен пізніше») previews show the pages.dev host; links stay valid after the domain moves because the function serves both.
- Universal Links / App Links (D89) come with the mobile wrappers, not here.

## Depends on
#93, #94, #67, #69, #70, #72.

## Implementation notes («Реванш разом», D19)
Read as the client asked (recommended reading, accepted on Pasha's behalf): after round 3 the button gives a link; the friend joins the #93 rematch after the match ends, not the running match.
- `POST /api/invites {kind:'rematch', roomId}` by a person of the match → `{id, path:'/c/{id}'}`; allowed after round 3 or on the results screen before the vote is decided, not in «Перша гра», while the table has a bot seat not yet promised to a guest; 409 `notInvitable` otherwise. The link is reusable (a normal room invite), 90 min.
- Preview `{nick, skin, taken, seats}` (nick null for 13–17); `GET /api/invites/{id}` → `{kind:'rematch', matchId}`.
- `POST /api/invites/{id}/rematch` accepts (403 `unavailable`: no seat, already in the match, a block either way with a member or another guest; no reason given), `GET` polls; both → `{status:'waiting'|'gone'}` or `{status:'ready', roomId}`. Then `joinById(roomId, {protocolVersion, matchId: roomId})` with the session.
- Guests live in the room's memory (no migration): a restart loses them, as it loses the vote. They take the rematch seats left after the ready members, in accept order; they never vote. A rematch room counts nobody as a newcomer, guests included.
- An accepted guest counts as holding a seat (#109 deletion waits) until the vote is decided. Guests count as people when the rematch room applies settings, so «Без таймерів» carries over only to a rematch without guests.
