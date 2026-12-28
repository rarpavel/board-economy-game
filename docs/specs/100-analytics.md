# 100 · Analytics with consent and invite funnel

Issue #100 (stage C). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes. User data: run /security-review.

## Goal
Product events of texts-v1 §10 are collected only after consent, from players 13+, without personal data, into storage in the EU that we own; the invite funnel (link → invitee's first roll) and the spec §12 target metrics can be read from it.

## Context
- Spec §12 «Аналітика» (D74 targets: first match finished ≥60%, D1 ≥25%, D7 ≥8%, matches with ≥2 humans ≥30%, rematch ≥35%, ≥1.5 invitees with a first roll per host, median match 35–60 min; D186 invite funnel; D187 8-week rule), §16а (D191 13–17 defaults), D244 (no events before the age step; under 13 only an anonymous counter; consent everywhere until the lawyer answers).
- texts-v1 §10 (event list, common fields, what is never sent), missing screen C24 (consent screen).
- Code: #69 users, #62 DB (drizzle + pg, migrations in `packages/server/migrations/`), #70 rate limits, #74 observability (Sentry is for errors, not product events), hooks left by #96 and #99.

## Decisions
1. **Tool** (texts-v1 §10 «Інструмент обираємо на кроці 5: хостинг у ЄС») (прийнято за дорученням Pasha): no third-party analytics vendor. Events go to our own Neon Postgres (EU region, same as the game DB) through the game server. Reasons: no new account, contract or cost; data stays in the EU; consent and deletion are in our hands; volumes at MVP scale (≤10⁵ events/day) fit Postgres. Revisit when volume or analysis needs outgrow SQL.
2. **Schema** (DB, extra care): `analytics_events(id bigserial, ts timestamptz, name text, user_pid text null, session_id text null, platform text, app_version text, locale text, account_week text, props jsonb)` partitioned by month; `analytics_counters(day date, name text, platform text, n int, primary key(day, name, platform))` for `age_gate_blocked`. `user_pid` = HMAC-SHA256(user id, `ANALYTICS_PID_KEY` secret), so deleting the user's link (#109) cannot be reversed from the table. Users get `analytics_consent_at timestamptz null`. *Part 1 (18.12, прийнято за дорученням Pasha):* no monthly partitions at MVP volume (an index on `ts` and batched retention instead; partitions when volume asks for them); the consent answer is the anonymous counters `consent_granted|declined|later` (texts-v1 §10: platform only); a guest merged into an account keeps the account's consent, and the guest's earlier events stay under the guest's pid (*changed by D766, §25 З506:* they move to the account's pid, and a deleted user's events are deleted with them); client events older than 25 h are dropped.
3. **Ingest**: `POST /api/events` with a batch ≤50; a Zod schema per event name with exactly the texts-v1 §10 fields (strict objects, enums as listed); unknown names or extra keys reject the whole batch with 400. Accepted only with a session whose user has consent. Rate limit 60 batches per user per hour (#70). Server-side events (`game_start`, `game_end`, `rematch`, `invite_first_roll`, `level_up` later) are written by the server directly, also only for users with consent.
4. **Client buffer** (D244; *changed by D767, §25 З508:* nothing is recorded before «Погодитися», the buffer only holds agreed events until the next batch): before the age step and before consent, events go to an in-memory + `localStorage` ring buffer (≤200 events, ≤24 h). Under 13: the buffer is wiped and the client sends one `POST /api/counters/age-gate-blocked { platform }` (no session, no ids; rate limited per IP). 13+: the consent screen follows the nick step; «Погодитися» sends the buffer, «Не зараз» wipes it. Consent can be withdrawn in Settings → «Приватність» (sets `analytics_consent_at = null`; new events stop at once).
5. **Consent screen (C24)**: one screen with a short purpose text, «Погодитися» and «Не зараз» of equal weight (no dark pattern); the text is new copy added to texts-v1.md (UK + EN) in this PR and reviewed again by the lawyer at step 8.
6. **Never sent** (texts-v1 §10): age, nick, email, IP, free text, device ids. The server drops `fly-client-ip` before writing; a test asserts no column or prop can hold them.
7. **Dashboard**: SQL views in a migration (`v_d1_d7`, `v_first_match_finished`, `v_humans_ge2`, `v_rematch`, `v_invite_funnel`, `v_match_duration`) and a script `pnpm --filter @rollisle/server metrics` that prints the spec §12 targets vs actual for the last 8 weeks, including the D187 8-week stop rule verdict. A scheduled workflow comes after the live DB exists (#71, Pasha's accounts). *Part 2 (18.12, прийнято за дорученням Pasha):* weeks are ISO weeks in UTC and the script reads the 8 complete weeks before the current one; each view counts a match once (several consenting players send the same `match_id`); matches (≥2 humans, rematch, duration) are finished ones (`game_end`), with `humans` taken from that match's `game_start`; D1/D7 mean an `app_open` exactly 1 / 7 UTC days after the first one, counted only for cohorts already due (once #122 retention drops 13-month-old `app_open` rows, long-time players would look new: revisit before then); «≥1,5 per host» = distinct invitees with `invite_first_roll` whose `inviter_pid` is a host with `invite_created` in the window, over those hosts; the verdict needs events in all 8 weeks, otherwise «замало даних». *✎ 23.12 (З72, З149):* the script now reads first match and D1/D7 from `v_first_match_daily` and `v_returns_daily` (the game's own tables, every player; D7 = a match on day 6–8), not from `v_first_match_finished` and `v_d1_d7`. Server events in this part: `friend_request` (sender), `friend_added` (the one whose action made the friendship), `block` (always `nick` until the block UI sends where it came from; a repeated block counts once), `report`, `invite_created`, `level_up` (meta worker). `game_start`, `game_end`, `rematch`, `invite_first_roll` come from the room in a later part.
8. **Retention**: raw events 13 months, counters forever, until #122 sets the final policy.

## Implementation notes (last events, spec §25 З491)
- `glossary_open` comes from «Як грати» in Settings and in the match menu, without `term` (the list opens whole). `rules_card_view` also counts goal, diff, why, remind_1–3 and situation_1–3 (`analytics/CardSeen.tsx`).
- `consent_declined` is not sent: the card has «Погодитися» and «Не зараз» (`consent_later`), and a withdrawal in Settings sends nothing.
- Not sent because the feature does not exist: `showcase_view` (the showcase waits for the first paid skin, #119) and `discord_activity_start`; `whats_new` and the `longpress` source.
- No calls without consent through the first match: `e2e/analytics-first-match.e2e.ts`.

## Acceptance criteria
- [ ] Zod schemas for every event of texts-v1 §10 with one valid and one invalid fixture each; extra key → batch rejected.
- [ ] No event reaches the server before age + consent (Playwright with route interception from app open to the first match: 0 calls to `/api/events` without consent; after consent the buffered events arrive in order).
- [ ] Under 13: buffer wiped; only `age-gate-blocked` with `{ platform }`; counter row incremented (DB test).
- [ ] Withdrawal in Settings stops events at once (client + server checks).
- [ ] `user_pid` is HMAC with the secret; unit test that the same user maps to the same pid and the raw id never appears in `props`.
- [ ] Funnel: `invite_created` → `invite_opened` → `invite_first_roll` joinable by `invite_id`; `v_invite_funnel` returns invitees with a first roll per inviter on a seeded fixture.
- [ ] `metrics` script prints each target with its value on seeded data and the 8-week verdict.
- [ ] Hooks of #96 (`hint_shown`, `hint_action`, `trade_result`) and #99 wired to the pipeline.

## Must not change
- Engine; game journal (analytics never reads or writes the journal tables during a match).

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Risks
- Legal text of the consent screen and the EU consent age are lawyer questions (step 8); the code keeps both as content and a constant.
- Consent everywhere lowers the measured share; metrics are read as «among consenting players» (texts-v1 §10).

## Depends on
#99, #94, #69, #70, #62.
