# 113 · 30 achievements

Issue #113 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No game rule changes; D206 content fixes are decided below as meta content.

## Goal
Exactly 30 achievements are computed from match facts after each match (and from friendships for S05), each unlocks once with its title or frame, counters survive merges by taking the maximum, and every trigger has a test.

## Context
- Spec §12 «Прогрес» (30 achievements; computed from the journal after the match), D161 (exactly 30), D176 (on merge counters take the max), D216 (titles: «Логістик» removed → «Усі шляхи»), D206 (G05 and G13 incentive fixes, see decision 3), D182 (C01–C06 titles do not depend on the skin).
- meta-game.md §4 (15 «Гра», 8 «Разом», 7 «Колекції»; rules: only from matches with XP > 0 (M7); bot matches count except «люди» ones (M8); counters never reset; not hidden; each gives a title or frame not sold), «Зміни v1.1».
- texts-v1 §8.1 (23 achievement titles, final names), §8.2 (7 frames), §10 (`achievement { ach_id }`).
- Specs: #111 (`MatchFacts`, `match_results.counted_progress`, meta job), #112 (catalogue, entitlements grant), #110 (friendships for S05), #99 (invites: who used whose link for S03), #93 (rematch origin for S02), #68 (newcomer badge, D118, for S07).

## Decisions
1. **Evaluator** (pure): `packages/server/src/meta/achievements.ts` exports the 30 definitions `{ id, group, humansOnly, target, progress(facts, ctx) → increment }`; `ctx` gives the match context (humans with ≥50% own turns, friends at start, host seat, rematch origin, newcomer seats, invite used, roles of this seat). One-shot achievements have `target = 1`; cumulative ones count across matches («за весь час»).
2. **Gate**: only seats with `counted_progress = true` (#111: XP > 0 and clock ≥ max(25% limit, 10 min)) progress (M7, D175). «Люди» achievements (S01–S04, S06–S08) also need ≥2 humans each with ≥50% own turns (D243). `call_friend` matches count for achievements (M4).
3. **D206 content fixes** (прийнято за дорученням Pasha): (a) auction achievements G04 and G05 count only auctions the player did **not** start by declining a purchase (no reward for refusing to buy); (b) G13 «День знижки» (landing on the FAIR cell = dice luck) becomes **G13 «Вдалий обмін» / "Perfect Fit": complete a set through a trade** (the trade gives you the last cell of a group); its title becomes «Вдалий збіг» / "Perfect Fit". The PR updates meta-game.md §4 and texts-v1 §8.1 (UK + EN) first; the count stays 30, 23 titles + 7 frames.
4. **Definitions** (meta-game §4 with decision 3): G01 finish first match; G02 complete a set; G03 all 3 objects of one group at level 3 in one match; G04 win an auction (decision 3a); G05 25 such auctions; G06 complete a trade; G07 25 trades; G08 first place (`counted_win`); G09 10 counted wins; G10 win without ever mortgaging; G11 2 full groups at once; G12 all 4 infrastructures at once; G13 decision 3b; G14 finish with each of the 6 roles; G15 50 finished matches; S01 finish with a friend; S02 10 matches started by «Реванш»; S03 a friend joined by your link/code/«Покликати друга» and reached results; S04 ≥4 humans; S05 5 friends (evaluated on friendship accept, not after a match); S06 host of 10 finished matches with ≥2 humans; S07 a match with another player who had the «Новачок» badge; S08 10 matches with the same friend; C01–C06 complete group A…F (by core group id, any skin); C07 all 6 groups over all time. Rewards = texts-v1 §8.1/§8.2.
5. **Storage**: `user_achievements(user_id, ach_id, count int, unlocked_at null, primary key)`; `user_achievement_sets(user_id, key, value)` for set-type progress (G14 roles, C07 groups, S08 per-friend counts). Unlock grants the reward through #112 (`entitlements`, source `achievement`) idempotently; analytics `achievement { ach_id }`.
6. **Merge** (#109 registry, D176, D216): `count = max(a, b)`, `unlocked_at = least(...)`; set-type progress = union; S08 per-friend counts max per friend after friend ids are merged; entitlements union. **Delete**: rows removed.
7. **Display data**: `GET /api/profile/achievements` returns all 30 with progress and unlock date (not hidden); screens are #116.

## Acceptance criteria
- [ ] Exactly 30 definitions; ids and reward items match meta-game §4 (as updated) and texts-v1 §8.1/§8.2; 23 titles + 7 frames.
- [ ] One test per achievement with a facts fixture that triggers it and one that does not (60+ tests), including: G04/G05 ignore auctions the player started by declining; G13 needs the set completed by a trade; G10 fails after any mortgage; G12 needs all 4 at the same time; «люди» achievements ignore a match with one human or with a human under 50% own turns; S05 unlocks on the 5th accepted friend without a match.
- [ ] Gate: a seat with `counted_progress = false` makes no progress.
- [ ] Idempotent: rerunning the meta job does not double counters; unlock grants once.
- [ ] Merge: counters take max, unlocks keep the earliest date, sets union.
- [ ] meta-game.md and texts-v1.md updated for decision 3 in the same PR.

## Must not change
- Engine, journal, golden replays; XP rules of #111.

## How to verify
```
pnpm lint && pnpm typecheck
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
```

## Risks
- Facts needed by a definition but missing from `MatchFacts` require a #111 facts extension; add the field with a default so stored facts stay readable.

## Depends on
#111, #112, #110 (S05, S08), #99 (S03).

## Implementation notes (part 1: server)
- Rewards live in `@rollisle/skins` `ACHIEVEMENT_REWARDS` (23 titles, 7 frames, names from texts-v1 §8). G13 is «Вдалий обмін» with the title «Вдалий збіг» / Perfect Fit (D206); texts-v1 and meta-game.md are updated.
- Definitions: `server/src/meta/achievements.ts` (pure, 30 entries: count, set, per-key). Storage: `user_achievements` and `user_achievement_sets` (migration 0016). Unlocking grants the reward as an entitlement with source `achievement`.
- Progress runs in the meta job once per match, only when the match counts for progress; human-only achievements need a match with people (humans who played at least 50% of their own turns). S05 updates when a friendship is accepted.
- New facts `maxedGroups` (G03) and `tradeCompletedGroups` (G13) are optional, so stored facts stay readable.
- Merge: counts take the greater value, sets are unioned, other users' S08 keys pointing at the guest move to the account. Delete removes both tables and S08 keys pointing at the user.
- `GET /api/profile/achievements` returns all 30 with progress.
- Part 2: the room must fill the meta-job context `hostSeat`, `rematch` and `inviters`; until then S02, S03 and S06 do not progress. The `achievement_unlocked` event (#100) and the screens (#116) come later.

## Implementation notes (part 2: room context)
- The room stores `hostSeat` (the host's seat at the start) and `rematch: true` (a rematch room) in the match's start settings; the meta job reads them from `matches.settings` (S06, S02). The restore ignores both.
- Inviters (S03) come from used invites of the match: «Покликати друга» names the seat, a friend invite into the waiting room names the friend (`to_user`). The friend's seat must have counted for progress (a person sat there, made ≥ 50% of its own turns and did not leave; leaves are not stored, a leaver's seat goes to a substitute). A plain link or code join does not record whose invite it was, so it does not count yet; a dismissed friend invite is also `used`, so a friend who dismissed it and joined anyway still counts.
