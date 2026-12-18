# 115 · Weekly friends league and leaderboard

Issue #115 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
Among a player and their friends, a weekly league (sum of the 5 best qualifying matches, 3/2/1 points by place) and an all-time table (wins in qualifying matches), reset Monday 00:00 by each player's time zone, with a Monday summary card where only the top 3 see their place.

## Context
- Spec §12 «Рейтинг» (only matches with ≥2 linked accounts of humans from different devices where the clock reached ≥25% of the limit (D175); a player who made <50% own turns gets no points, the rest still count (D176)), «Прогрес» (league threshold max(25% limit, 10 min), D243; weekly league = sum of the 5 best matches, place shown only to top 3 (D202); reset Monday 00:00 account time zone (D184)), «Покликати друга» (not in statistics, D19).
- meta-game.md §6 (one table, tabs «Тиждень» / «Весь час» (M13); composition = player + mutual friends; guest sees only own row and a call to link (D77); points 1st 3, 2nd 2, others 1, last always 1, duel 3 and 1; tie: more wins in the week, then who reached the points earlier; Monday summary card; no rewards for places (M15)); «Зміни v1.1» (D202).
- UX v2 §4.1 «Вкладка Ліга» (rows, own row pinned, countdown «до скидання 2 д 4 год»), mockup H02; texts-v1 §10 `game_end.league_counted`.
- Specs: #111 (`match_results.league_eligible`, `counted_win`, `meta/time.ts` week key), #110 (friendships), #109 (time zone, linked accounts).

## Decisions
1. **Points per match** (stored in `match_results.league_points smallint null`, written by the #111 job for `league_eligible` seats): place 1 → 3, place 2 → 2, others → 1; the last place always 1; in a 2-player match 3 and 1. A seat under 50% own turns gets null (no points) while the others keep theirs (D176).
2. **Weekly score** (D202): for user U and week W (U's time zone), take U's `league_points` from matches finished in W, sort descending, sum the best 5. Wins in W = count of `counted_win and league_eligible`. Ranking among U + U's mutual friends: score desc, wins desc, then the earlier time the score was reached (timestamp of the match that completed the counted set) asc. Each viewer sees every row computed with the **viewer's** week window (D184: a match falls into each participant's week by their own zone; in the viewer's table everyone is measured over the viewer's week).
3. **All time** (M13): wins in `league_eligible` matches, with the count of such matches next to it.
4. **Compute on read** (прийнято за дорученням Pasha): `GET /api/league?tab=week|all` queries `match_results` for U and friends (index `(user_id, finished_at)`; ≤ a few hundred friends × ≤ dozens of matches a week) — no materialised table at MVP scale. A weekly job at each user's local Monday 00:05 writes `league_week_summaries(user_id, week_key, place, points, matches, top3 bool)` for the summary card.
5. **Summary card** (D202, M15): on the first app open of the week, if the previous week had ≥1 qualifying match: top 3 → «Ти {place}-й серед друзів, {points} очок»; others → «Ти грав {n} партій»; no rewards. Copy from texts-v1 (keys added there first if missing). Weekly push is #120.
6. **Guests** (D77): see only their own row and the card «Прив'яжи вхід, щоб змагатися з друзями»; guest matches are never `league_eligible` anyway (linked accounts only).
7. **Results screen**: «Ліга: +{points}» line when the seat earned points; nothing otherwise.

## Acceptance criteria
- [ ] Points: 4-player match 3/2/1/1; 2-player 3/1; seat with 49% own turns gets null and the others keep points; `call_friend` match gives none; guest seat gives none; match below max(25% limit, 10 min) gives none.
- [ ] Weekly sum takes the best 5 of 7 matches; ties broken by wins then earlier time.
- [ ] Time zones: a Sunday-night match lands in different weeks for a Kyiv and a Tokyo friend; each sees their own week.
- [ ] All-time tab counts only league-eligible wins.
- [ ] Summary: top-3 card with place and points, others with match count, no card after a week without qualifying matches; shown once.
- [ ] Guest sees only own row and the link card.
- [ ] Query plan check: `EXPLAIN` uses the `(user_id, finished_at)` index (test with seeded data).

## Must not change
- Engine; XP and achievements; #111 eligibility rules.

## How to verify
```
pnpm lint && pnpm typecheck
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
```

## Risks
- Compute-on-read may need a cache if a user has many friends; the API returns in one query and can be cached for 60 s per user later.

## Depends on
#110, #111.

## Implementation notes (part 1: server)
- `match_results` gains `league_points` (decision 1, `meta/league.ts` `leaguePoints`) and `finished_at` with the index `(user_id, finished_at)`; the migration backfills `finished_at` from `matches`. Until #111 part 3 sends device hashes, no seat is league-eligible (fail closed), so every match writes null points.
- Reads are computed on request (`meta/league-store.ts`): `GET /api/league?tab=week|all` → `{ tab, rows: [{ userId, nick, place, me, points, wins, matches }], linkToCompete, resetsAt }`. «Тиждень» measures everyone over the viewer's week; «Весь час» puts wins in `points` and sorts by wins.
- Summary (decision 5): instead of a job at each player's Monday 00:05, the summary of the last finished week is written on the first `GET /api/league/summary` after it (the same result, no scheduler). It answers `{ card }` (null after a week without league matches or once seen); `POST /api/league/summary/seen { week }` marks it shown. Only the top 3 get place and points.
- Delete removes the summaries; merge needs no step (results move with the seats, #109).
- Decision 7 (server): after the end the room asks `match_results` for its seats' points (2, 5, 10, 20 and 40 s after the finish, inside the 60 s results window; the meta job writes all seats in one transaction about 2 s after the end) and sends `{ type: 'league', points }` (1–3) only to the members of a seat with points, again to one who rejoins the results room. Additive protocol message, protocol stays 8. The client line and the screens are #116.
- Weekly push (#120 decision 4c): `push/weekly.ts` runs every 10 min in each process. A player with a subscription, the weekly switch on and a league match in the last 15 days, outside quiet hours and with no `weekly` push since their local Monday 00:00, gets `{ kind: 'weekly', nick: null, url: '/league' }` when `summaryOf` has a card not yet seen (that read fixes the summary, as decision 5). `sendPush` keeps one push a day: a used Monday moves it to the next 09:00.
- The league reads rows with `league_points` set, not `league_eligible`: a newcomer in «Навчальний темп» with 25–49% own turns can be league-eligible but has no points (D176), and is left out of wins and all-time too.
- «Весь час» ties on wins go to fewer league matches, then by id (meta-game §6 sets no tie-break).
- The summary is fixed on the first read after the week. A match whose meta job finished after that read is left out (the job runs about 2 s after a match). A friendless player with a league match is 1st of 1; #116 may hide the place when the circle has fewer than 2 people.
- Friends with a block in either direction are left out of the table, as a guard against a block that raced an accept.
