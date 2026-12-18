# 111 · XP and levels computed from the journal after a match, with anti-farm

Issue #111 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No game rule changes: the engine is untouched (spec §12 «XP і досягнення рахуються з журналу після партії, `engine` не чіпаємо»). This issue also fixes the meta numbers that D206 left open (decision 6), as meta content, not game rules.

## Goal
After every finished match a server-side meta step replays the journal, extracts per-seat facts, and awards XP and levels to every human by the spec §12 rules, with the anti-farm thresholds (D175, D176, D243, D263) covered by tests — the stage D criterion «анти-фарм протестовано». The same facts feed achievements (#113), weekly goals (#114) and the league (#115).

## Context
- Spec §12 «Прогрес» (100 XP per finished match, first 150; +30/+15 for 1st/2nd; +30 with a friend; 30 levels, cost 150 + 40 × (L − 1); bots-only matches from the 4th of the day ×0.6; «Здатися» before round 5 = 0 XP; anti-farm: XP × min(1, clock ÷ 40 min) (D243); wins, achievements, goals and league only at clock ≥ max(25% of limit, 10 min); XP only for ≥50% own turns without substitution, a turn ended by timeout with no player action is not own (D263; newcomer in the first «Навчальний темп» match: 25%); «≥2 людей» = two humans each with ≥50% own turns), «XP у граничних випадках» (D150, D176), «Локальний час» (D184), «Покликати друга» (D19: such a match does not go to statistics).
- Decision log: D70, D75, D119, D150, D175, D176, D206, D243, D263.
- meta-game.md §2 (sources, edge-case table, M1–M5), «Зміни v1.1»; texts-v1 §10 (`game_end` fields `xp`, `league_counted`, `own_moves_share`; `level_up`).
- Code: `packages/server/src/db/schema.ts` (`matches`, `match_seats.turns_total`, `turns_substituted`), `persistence.ts`, `match-room.ts` (match end), `room-snapshot.ts` (`clockMs`, pause totals), engine `reduce` + domain events (#151) for replay, #67 substitute counters, #68 settings (limit, tempo), #95 (`first_game_at`, preset), #99 (`matches.call_friend`), #109 (time zone, merge registry), #110 (friendships with `since`).

## Decisions
1. **Pipeline** (прийнято за дорученням Pasha): the transaction that marks a match `finished` (#62/#63) also writes `matches.clock_ms`, `real_ms`, `rounds`, `limit_min`, `tempo` (columns, migration) and inserts `meta_jobs(match_id pk, status, attempts, last_error)`. A worker in the server process (one per machine, `FOR UPDATE SKIP LOCKED`, retry with backoff, alert after 5 failures via #74) runs the meta step. Results are written once: `match_results(match_id, seat, primary key)` makes the step idempotent; a rerun after a crash skips seats already written. The player's results screen shows XP when the job is done (the room sends `{ type: 'meta', xp, levelUp? }` if the job finishes while the room is open; otherwise the profile shows it).
2. **Facts** (pure, no I/O): `packages/server/src/meta/facts.ts` `extractFacts(entries, roomEnd): MatchFacts` replays the journal with engine `reduce` and collects per seat: final place, capital, rounds played and total, own turns / total turns (D263 rule from the journal: a turn counts as own if it holds ≥1 action with `actor = seat` that is not a system default), substituted turns (cross-checked with `match_seats`), exit kind (`finished | bankrupt | bankruptLeft | surrender(round) | leave`), role, auctions won (and whether this seat started the auction by declining a purchase), trades completed, groups completed (cell owner snapshots), max simultaneous full groups, infrastructure count max, levels built, levels bought on the FAIR cell, rent received count, mortgages used, whether the seat ever had a mortgage. Stored as `match_results.facts jsonb` (small, integers only) so later meta changes can recompute without the journal (#122 deletes journals after 30 days).
3. **Who is a human, who is a friend**: humans = seats with `match_seats.user_id`; bots never get rows with a user. «Друг» for the bonus = a mutual friendship with `since < matches.started_at` (M3). «≥2 людей» = two humans each with ≥50% own turns (D243).
4. **XP formula** (`meta/xp.ts`, integer arithmetic, basis points, floor at the end — M2):
   - no XP: `leave`; surrender before round 5; own-turn share < 50% (25% for a newcomer in the first «Навчальний темп» match, D243); substituted ≥ 50% of own seat's turns (D176).
   - base: 100, or 150 for the user's first finished match ever (`users.finished_matches` before this match = 0); bankrupt spectator, bankrupt who left spectating, and surrender from round 5 → `max(30, floor(100 × roundsPlayed ÷ rounds))` (D150, D176); a friend who took a bot seat by «Покликати друга» → the same share formula (M4).
   - bonuses by final place: +30 first, +15 second; +30 if a friend (decision 3) is in the match, once.
   - multiplier = the smaller of: clock factor `min(10 000, clockMs × 10 000 ÷ 2 400 000)` bp (D243) and bots-only factor 6 000 bp when the match had one human and it is the user's 4th or later bots-only finished match of the local day (D184 time zone of #109). One factor applies, they never multiply (M1). Clock factor is 10 000 for the «Перша гра» (D150) and for a newcomer in their own «Навчальний темп» match (D119, D176 carried over to D243's clock factor) **(прийнято за дорученням Pasha)**.
   - `xp = floor((base + place + friend) × multiplier ÷ 10 000)`.
5. **Counting flags per seat** (stored in `match_results`): `counted_win` (place 1 and clock ≥ max(25% limit, 10 min) and not `call_friend`), `counted_progress` (xp > 0 and the same clock threshold — gate for achievements and goals, M7, D175), `league_eligible` (counted_progress, the seat is a linked account, ≥2 humans with ≥50% own turns from different devices, not `call_friend`). «Different devices» = different Better Auth sessions with different user agents and IP /64 at join, recorded by the room in `match_seats.device_hash` (salted hash, migration) — a heuristic, documented as such.
6. **Levels and D206** (meta content, прийнято за дорученням Pasha): D206 asks for a reward every ~1 500 XP after level 20 and goals ≤40% of XP at 2 matches a week, while §12 keeps «150 + 40 × (L − 1)». Resolution: the formula holds up to level 20 (cumulative 9 690 XP, as in meta-game §2.3); each level from 21 to 30 costs 750 XP, so a reward (every even level) arrives every 1 500 XP; level 30 at 17 190 XP. After 30, every further 750 XP adds a «зірка» counter shown in the profile, without rewards (D206); XP keeps accumulating (M5, `track_id` field kept for seasons, D77). Weekly goal XP for D206 is set in #114. The PR updates meta-game.md §2.3 (table and note) and spec §12 is not edited (D188 is for game rules; this is a meta number, recorded in the PR).
7. **Time keys**: `meta/time.ts` gives the local day key and the ISO week key (Monday 00:00) of a UTC instant in a user's effective time zone (#109, D184); #114 and #115 reuse it.
8. **Storage**: `user_progress(user_id pk, xp_total int, level smallint, stars int, track_id text null, updated_at)`; `match_results(match_id, seat, user_id null, place, capital, xp, xp_breakdown jsonb, counted_win, counted_progress, league_eligible, facts jsonb)`; `users.finished_matches` +1 when a human reaches results (not for `leave`). All writes of one match in one transaction with the job's status.
9. **Level-up**: multiple levels at once grant all rewards together (#112 hook `onLevelUp(user, from, to)`); analytics `level_up` per new level and `game_end.xp`, `league_counted`, `own_moves_share`.
10. **Merge** (#109 registry, D165, M16): guest XP is added to the account only if `guest_merges = 0`; level recomputed from the sum; `match_results.user_id` repointed. **Delete**: `user_progress` removed; `match_results.user_id` set to null.

## Acceptance criteria
- [ ] `extractFacts` unit tests on hand-built journals for every field; property test: facts extraction never throws on all golden replays in `packages/engine/test/golden/` and own + substituted turns = total turns.
- [ ] XP table tests (one case per row of meta-game §2.2 and spec §12): first match 150; place and friend bonuses; friend must predate the match start; surrender round 4 → 0, round 7 of 20 → max(30, 35) = 35; bankrupt spectator share; leave 0; 49% own turns → 0, 50% → XP; newcomer first «Навчальний темп» 25% threshold; substituted ≥50% → 0; a timeout turn without action is not own, a server-proved turn with one action is own (D263).
- [ ] Anti-farm tests (stage D criterion): clock 20 min → ×0.5; clock 40+ min → ×1; 4th bots-only match of the local day → min(clock factor, 0.6), not the product; the day boundary uses the account time zone (two users in different zones in the same match get different day counts); «Перша гра» and newcomer «Навчальний темп» get clock factor 1; wins and progress not counted under max(25% limit, 10 min); `call_friend` match: XP yes, `counted_win` and `league_eligible` no.
- [ ] Level table: cumulative XP for levels 1–20 equals meta-game §2.3; 21–30 step 750; stars after 30; several levels in one match call `onLevelUp` once with the range.
- [ ] Idempotency: running the job twice writes once; crash between seats resumes; journal of an abandoned match creates no job.
- [ ] Merge: guest XP added once per account; second guest merge adds no XP.
- [ ] meta-game.md §2.3 updated with the D206 curve and a note; no engine file changed (`git diff --stat packages/engine` empty).

## Must not change
- Engine, golden replays, journal format; room timing; spec v9 game rules.

## How to verify
```
pnpm lint && pnpm typecheck
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
```

## Risks
- Replaying long journals in the request path would be slow: the job runs off the room's hot path; a 1 000-action replay is tens of ms.
- «Different devices» is a heuristic; a determined farmer with two phones still passes it. The clock and own-turn thresholds bound the gain (D243: 144–225 XP/h in every vector).

## Depends on
#109, #110 (friend bonus; until it lands the bonus is 0), #63, #67, #95, #99.

## Implementation notes (part 3: device hash)
- `device.ts`: `<ua>.<ip>`, two HMAC-SHA256 parts of the socket's user agent and trusted client IP (`CLIENT_IP_HEADER`, IPv4 or IPv6 /64), keyed with a key derived from `BETTER_AUTH_SECRET` (no new secret). Two seats are different devices only when both parts differ («different user agents and IP /64»): the user agent alone is the client's to choose, so two browsers on one network are one device. No key, no user agent, an unknown or loopback address → no hash, which never counts as another device (fail closed; local play and e2e never make league matches).
- The room takes it in `onAuth`, keeps the latest per user and writes it per human seat in `match_seats.device_hash` at the start (migration 0026); a rematch room, which starts before its members join, takes each member's device from the finished match. A «Покликати друга» seat gets none: such a match is never in the league.
- The meta job uses the hashes for `league_eligible` and empties them in the same transaction; retention `oldDeviceHashes` empties those of matches whose job never ran, 30 days after the end.

