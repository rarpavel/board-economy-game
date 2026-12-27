# 114 · Weekly goals (3 from pool, 60 XP after D206)

Issue #114 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No game rule changes; the goal XP value and pool fixes resolve D206 as meta content.

## Goal
Every player has 3 weekly goals (2 «Гра» + 1 «Разом») from the pool, chosen deterministically, one replaceable per week, reset on Monday 00:00 by the account time zone, progressed only by counted matches, each granting XP once.

## Context
- Spec §12 «Прогрес» (3 weekly goals; goals and league only at clock ≥ max(25% limit, 10 min)), «Локальний час» (D184), D70, D206 (goals: W03 → «Виграй аукціон», W09 replaced by a goal without dice dependency, W15 removed, W06 not given in a duel; goals ≤40% of XP at 2 matches a week).
- meta-game.md §5 (pool W01–W15, 100 XP each, Monday 00:00 local, 2 «Гра» + 1 «Разом», one replacement a week (M11), no repeat of last week, deterministic by (player, week) (M12), only matches with XP > 0 (M7)), §8 (M16: on merge the account's goals stay).
- texts-v1 §10 `weekly_goal_done { goal_id }`; UX v2 §4.3 item 3 (profile rows «2 / 3 партії з другом»), UX v2.1 «заміна цілі».
- Specs: #111 (facts, `counted_progress`, XP grant and level-up), #113 (same auction rule), #109 (time zone), #110 (friends at start).

## Decisions
1. **D206 resolution** (прийнято за дорученням Pasha): goal XP = **60** each (180 a week). Check: 2 matches a week with a friend ≈ 2 × (100 + 30 friend + ~11 average place bonus) = 282 XP; 180 ÷ (282 + 180) = 39% ≤ 40%. Pool changes: W03 «Виграй аукціон» (1, not started by your own declined purchase — same rule as #113); W09 «Збери групу обміном» / "Complete a set by trade"; W15 removed; W06 «Посядь 1-ше або 2-ге місце» progresses only in matches with ≥3 players. Pool = W01–W10 («Гра», 10) + W11–W14 («Разом», 4). The PR updates meta-game.md §5 (and the 100 → 60 note, with the computation) and texts-v1 if goal texts live there.
2. **Week key**: ISO week starting Monday 00:00 in the user's effective time zone (#109), from the #111 `meta/time.ts` helper; a match counts in the week of its `finished_at` in that zone (D184). The same key is used by #115 and analytics `account_week`.
3. **Selection** (M11, M12): on first read in a week, `pickGoals(userId, weekKey, lastWeekIds)` = deterministic: HMAC-SHA256(`GOALS_KEY`, userId + weekKey) seeds an integer stream that orders the pools; take the first 2 «Гра» and 1 «Разом» not in last week's set. Replacement: `POST /api/goals/replace { slot }` once a week for any open slot (a «Разом» slot too since З148, 23.12), next «Гра» candidate from the same stream that is not current or last week's. No `Math.random`, no `crypto.randomInt` needed (determinism is the point; lint rule satisfied).
4. **Progress**: the #111 meta job updates `user_weekly_goals(user_id, week_key, slot, goal_id, target, progress, done_at, replaced bool)` for seats with `counted_progress` (M7); «Разом» goals also need ≥2 humans with ≥50% own turns (D243). When a goal completes: +60 XP into `user_progress` (no multiplier, meta-game §2.2), level-ups through #111/#112, analytics `weekly_goal_done`. A goal never needs losing, harming oneself or throwing a match (meta-game §1.7) — checked by review of the pool.
5. **Merge** (#109, M16): the account's goals stay; the guest's goal rows are dropped (their XP was already in the guest's XP total, merged by #111's once-per-account rule). **Delete**: rows removed.
6. **API**: `GET /api/goals` returns the 3 goals with progress, the replacement availability and the time until reset (for the profile and the hub badge); screens are #116.

## Acceptance criteria
- [ ] Selection is deterministic (same user and week → same goals on any device/process), always 2 «Гра» + 1 «Разом», never repeats last week's ids; replacement once per week, only «Гра».
- [ ] Week boundary by account time zone: a match finished Sunday 23:30 Kyiv counts for that week for a Kyiv user and for the next week for a user in Asia/Tokyo (fixture with two users).
- [ ] One progress test per goal W01–W14 from facts fixtures; W03 ignores self-started auctions; W06 ignored in a 2-player match; «Разом» goals ignore matches with one human.
- [ ] Completed goal adds 60 XP once (rerun-safe) and can trigger a level-up with rewards.
- [ ] meta-game.md §5 updated (pool, 60 XP and the D206 computation).
- [ ] Merge keeps the account's goals.

## Must not change
- Engine, journal; XP formula of #111.

## How to verify
```
pnpm lint && pnpm typecheck
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
```

## Risks
- `GOALS_KEY` rotation would change selections mid-week; rotate only between weeks (documented next to the secret).

## Depends on
#111, #109.

## Implementation notes (part 1: server)
- Pool and choice: `server/src/meta/goals.ts` (pure). The stream is HMAC-SHA256(`GOALS_KEY`) of user, week, group and block; unset `GOALS_KEY` uses a fixed development key (still deterministic). Selection skips last week's ids, including a replaced one.
- W13 «Реванш» and W14 «Друг за твоїм кодом» are in the pool but not offered until the room records rematches and invites for the meta job (#113 part 2). Goals already stored keep counting.
- Storage: `user_weekly_goals` (one row per slot; `keys` for W07; `replaced_from` marks the week's one replacement). Goals are chosen on the player's first read of the week (decision 3). A match moves only goals already chosen, so the hub must `GET /api/goals` on load and again at `resetsAt` (an acceptance criterion for #116); until then a match in an unread week is lost for goals.
- Meta job: counted seats only (M7). A goal completes once (the update skips done goals), and its 60 XP lands in `user_progress` with the match XP, so a level-up and its rewards come in the same step.
- API: `GET /api/goals` → `{ week, goals: [{ slot, id, group, target, progress, done }], canReplace, resetsAt, goalXp }` (`goalXp` = `GOAL_XP`, spec §25 З444); `POST /api/goals/replace { slot }` → the same view, 400 for the «Разом» slot, 409 `used`/`done`/`none`.
- Merge: the guest's goal rows are dropped; delete removes the rows.
- Later: the `weekly_goal_done` event (#100) and the screens (#116).

> 22.12.2026: on the VPS (ADR 0009) `GOALS_KEY` is unset and the server derives it from `BETTER_AUTH_SECRET` (`packages/server/src/derived-keys.ts`); an explicit value still wins.
