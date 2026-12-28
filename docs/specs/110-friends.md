# 110 · Friends: mutual requests, code/link, block and report, limits

Issue #110 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes. User data and abuse controls: run `/security-review` before the PR.

## Goal

Players become friends only by mutual confirmation — a one-tap request after a shared match, or by a personal code/link — can invite friends to their room, see an optional online status, and can block and report a player from the player card and the results screen, with the D183 limits.

## Context

- Spec §12 «Друзі» (D183: mutual friendship; request after a match in one tap or by code/link, the other side confirms; block and report; next request to the same person after a decline only after 14 days; ≤20 outgoing requests per day; «в мережі» can be turned off, off for 13–17; nicks not unique, tag #1234 in code search; «Нещодавні гравці» only from the last 10 matches, no search), D183 full text in the decision log (a blocked player does not see your status, cannot invite you and cannot get into a room with you by link), §16а «Друзі», D191.
- UX v2 §4.1 (Друзі tab: incoming requests block, friend row 64 pt with status text, sort, «Запросити», empty state; «Додати» sheet: «Мій код» 6 chars of the room-code alphabet, copy/share, «Код друга» with the error texts, «Нещодавні гравці»), §2.1 block (invites: state «друг у партії», 10 min expiry), §3 hub badges.
- Mockups H01 (Друзі), DH2 (desktop friends); missing-screens D5 («Додати», request confirm), D11 (player card), D12 (block and report).
- texts-v1 §10 events `friend_request`, `friend_added` (`source`: after_game, code, link), `block`, `report` (`target`: nick, request, invite).
- Specs: #109 (accounts, merge and delete registries), #99 (invites table, links, OG), #93 (results screen, rematch), #101 (local mute), #70 (rate limit store), #120 (push delivery).
- Code: `packages/server/src/room-code.ts` (`ROOM_CODE_ALPHABET`), `lobby.ts` (join by code), `match-room.ts`.

## Decisions

1. **Who can have friends** (прийнято за дорученням Pasha): guests too (D31: guest profile keeps friends; D165 merges them). The league (#115) still counts only linked accounts.
2. **Schema** (DB, extra care): `users.friend_code text unique` (6 chars, `ROOM_CODE_ALPHABET`, crypto, generated lazily) and `users.tag smallint` (0000–9999, crypto, not unique); `friendships(user_lo, user_hi, since, primary key(user_lo, user_hi))` with `user_lo < user_hi`; `friend_requests(id, from_user, to_user, source /* after_game | code | link */, match_id null, created_at, expires_at /* +14 days */, decided_at null, result null /* accepted | declined | expired | cancelled */)` with a partial unique index on open requests per pair; `blocks(blocker, blocked, created_at, pk(blocker, blocked))`; `reports(id, reporter, target_user, kind /* nick | request | invite */, match_id null, created_at, status /* open | actioned | dismissed */)`; `users.show_online boolean not null` (default true, false when `minor_until` is in the future — #121 owns the default rule).
3. **Requests** (D183): `POST /api/friends/requests { toUserId, source, matchId? }` for after-game (both users must hold seats in that match, while it is running or paused or within 7 days of its end; the in-match case is the player card's «Додати в друзі», scenario audit r1 group 4 H6, 23.12) or `{ code }` for code/link (`/f/{code}` link opens «Додати друга» with the code filled, UX v2 §3 deep links). Refused with a reason key: own code, already friends, open request exists, blocked either way (same answer as «Такого коду немає», so a block is not revealed), declined less than 14 days ago (silently stored as declined, no new notification), ≥20 outgoing today (rolling 24 h), rate limit 10 code lookups per minute per user (#70). A request crossing an open request in the other direction accepts both at once.
4. **Accept/decline/remove**: `POST /api/friends/requests/{id}/accept|decline`, `DELETE /api/friends/{userId}`; removal is silent; requests expire after 14 days (daily job).
5. **Block and report** (D183, §16а): from the player card (in the waiting room, in a match via the avatar, on results) and from friend rows/requests/invites: «Заблокувати» (confirm sheet) and «Поскаржитися» (kind picked from the context: nick, request or invite). Block = remove friendship, cancel open requests both ways, hide status, refuse invites, refuse joining a waiting room by code/link where any human member has a block with the joiner in either direction (`join` answers the generic «Кімната недоступна» key; nobody learns who blocked), and auto-mute that player's reactions (#101) in any shared match. Already-running matches are not affected. Report stores a row and does nothing visible; `pnpm --filter @rollisle/server moderation reports` lists open reports with the reported nick, and `moderation reset-nick <userId>` replaces a nick with a generated one (#69). DSA notice-and-action wording is for the lawyer (#123).
6. **Status** (D183): «у мережі» = an authenticated API call or socket in the last 2 min; «у партії · N хв» = a seat in a `playing` match; else «був N днів тому» from `users.last_seen_at` (updated at most once per 5 min). Shown only to friends, only when the subject has `show_online = true`, never to blocked users. Settings → «Показувати, що я в мережі».
7. **Invites to a room**: friend row «Запросити» creates a room invite (#99 table, new `kind = 'friend'`, `to_user`, expires in 10 min, UX v2.1); if the inviter has no waiting room, one is created with the host's default settings and the inviter goes to it. Delivery: hub inbox `GET /api/inbox` (requests, invites, rematch offers) polled every 10 s while the app is visible (✎ 23.12, scenario audit r1 group 4 M3: was 30 s; the open «Друзі» polls `/api/friends` as often, and the hub marks «Друзі» with the waiting requests) plus push when #120 lands; a banner in the hub with «Приєднатися» / «Не зараз». A friend who is in a match shows «друг у партії» and cannot be invited.
8. **Recent players**: humans from the user's last 10 finished matches, excluding friends and blocks, with «Додати» (`source: after_game` while within 7 days, else needs the code).
9. **Results screen**: «Додати в друзі» per human seat (hidden for friends and blocks), one tap sends the request; player card and results get «Заблокувати», «Поскаржитися».
10. **Merge and delete** (#109 registries): merge = union of friendships and blocks (a block wins over a friendship), open requests repointed; delete = remove all rows of the user; reports by the user stay with `reporter = null`.
11. **Copy**: UX v2 §4.1 texts and error lines; any missing key (block/report sheet, «Кімната недоступна», inbox banner) is added to texts-v1.md (UK + EN) first and named in the PR.

## Acceptance criteria

- [ ] DB tests: friendship only after accept; crossing requests auto-accept; 21st request in 24 h refused; re-request after decline refused for 14 days and allowed after (fake clock); request expires after 14 days; after-game request needs a shared match ≤7 days old.
- [ ] Block: removes friendship and requests, hides status, refuses invites, code request answers like «Такого коду немає»; joining a waiting room with a blocking member is refused with the generic key in both block directions; running matches unaffected.
- [ ] Report row stored with kind and context; moderation CLI lists it; `reset-nick` changes the nick to a generated one.
- [ ] Status: visible only to friends with `show_online`; 13–17 default false; «у партії · N хв» from a playing seat.
- [ ] Invite: friend gets an inbox item within one poll; expires after 10 min; «Приєднатися» joins the room through the #94/#99 flow.
- [ ] Merge/delete registry steps tested.
- [ ] Client e2e (two browser contexts): finish a match → «Додати в друзі» → other accepts → both see each other in Друзі; add by code; block from the player card.
- [ ] Analytics events `friend_request`, `friend_added`, `block`, `report` with the texts-v1 fields only.

## Must not change

- Engine, journal; room join rules for non-blocked players; #99 invite semantics for existing kinds.

## How to verify

```
pnpm lint && pnpm typecheck
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

`/security-review` before the PR.

## Risks

- Friend codes are enumerable at 6 chars: lookups are rate limited and reveal only nick and tag.
- Polling the inbox costs requests: 10 s only while visible (✎ 23.12, was 30 s); push (#120) carries the urgent part.

## Depends on

#109, #99, #93.

## Implementation notes (part 1: server)

- Part 1 is the server: schema (migration 0011), `src/friends/` (codes, requests, block, report, status, recent players), HTTP routes in `friends/http.ts`, the moderation script (`pnpm --filter @rollisle/server moderation`), merge and delete registry steps, retention rules. Part 2: refusing a room join across a block and invites (with #99), the client screens, analytics events (#100).
- Status: «у мережі» = a seat in a live room of this server, or `last_seen_at` within 2 min. `last_seen_at` is written at most once a minute (decision 6 said 5; with 5 an active player would read offline 3 minutes of every 5). Today only the friends routes touch it; other API routes and sockets can add `touch` when they need it.
- 13–17: status is hidden whatever `show_online` says, `PUT /api/profile/show-online {show:true}` answers 409 `minor`, migration 0011 turns it off for current minors, and a merge keeps the stricter value. #121 owns the rest of the minor defaults.
- A request swallowed during the 14-day cooldown is stored declined and already expired, so it does not restart the 14 days. Accepting across a block makes no friendship; a merge cancels open requests that cross a block, a friendship, or a crossing request.
- Expiry has no separate daily job: every read filters on `expires_at`, `sendRequest` closes expired pairs, and retention counts from `coalesce(decided_at, expires_at)`. `expireRequests` is there for a job if one is needed.
- The code lookup preview (nick and tag before sending) comes with the client in part 2.

## Implementation notes (decision 9: who sits where)

- The room sends `players` {seats: [{seat, userId, nick|null, tag|null}]} to members with a seat only (never to spectators): at the start, on each member's join or rejoin, and to the others when someone (re)joins. A seat whose person the room has not seen with a session (a restored match before the rejoin) is absent.
- (прийнято за дорученням Pasha) A 13–17 player's nick is null for the other players, as in the #99 previews (D191 conservative defaults; #121 owns the minor rules); «Додати в друзі», «Заблокувати», «Поскаржитися» still work by `userId`.
- D771: `userId` of the others in `players` and in `GET /api/friends/recent` is `seat:{matchId}:{seat}`, not the permanent id; the after-game request, blocks and reports take it from someone who sat in that match. `GET /api/friends?match={matchId}` adds `refs: [{userId, ref}]` for friends, request senders and blocked players seated there.

## Implementation notes (decision 7, server)
- `POST /api/friends/{userId}/invite {roomId}`: the caller must sit in that waiting room (the client creates one first when there is none, with the host defaults) → `{id}`; 403 `notMember`; 409 `{refused: 'notFriends' | 'inMatch' | 'notWaiting'}` (a block reads as `notFriends`). The same pair and room again returns the open invite. 20 a minute per user.
- `GET /api/inbox` → `{requests, invites: [{id, fromUserId, nick, tag, code, expiresAt}]}`; only invites whose room still waits on this server. `POST /api/inbox/invites/{id}/accept` → `{code}` (join by code; the block check of code joins applies), `…/dismiss` → 200; 404 when used, expired or gone.
- Rematch offers in the inbox wait for a defined source (the #93 rematch happens on the results screen; «Реванш разом» uses its own link).
- A friend who hides their status (`show_online` off, or 13–17) is never refused as `inMatch`: decision 6 wins over decision 7 there (прийнято за дорученням Pasha), so the refusal reveals nothing. Removing a friend uses up open invites between them. #99 routes answer 404 for `friend` invites (the inbox is the only way in).
- A new invite sends the #120 `friendInvite` push (`/r/{code}`; no nick for a 13–17 inviter). A block uses up open invites both ways. Migration 0022 adds `invites.to_user` (FK cascade); merge repoints it to the account.
