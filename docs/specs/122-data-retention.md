# 122 · Data retention: full journal 30 days, guests 7 days

Issue #122 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes. Privacy-relevant: run `/security-review` before the PR.

## Goal
Scheduled jobs enforce the retention the privacy policy will promise: a match keeps its full journal and snapshot for 30 days, then only its summary; guests without matches are deleted after 7 days; every other personal table has a written term and a job; the terms are documented for the privacy policy and the lawyer.

## Context
- Spec §16а (privacy policy and defined terms: full match journal 30 days, then only the summary; guests without matches 7 days (D88, D93)), D82 (dispute replay with the stored engine version — possible only while the journal exists), D90 (journal holds seat ids only), D92/#75 (backups: daily dumps 35 days, monthly dumps 12 months).
- Specs: #62 (`journal` append-only by trigger on UPDATE; DELETE allowed for this job; `snapshots`), #69 (daily guest cleanup job — already deletes guests >7 days without `match_seats`), #111 (`match_results` with `facts` = the summary that survives), #100 (analytics raw 13 months, counters forever, «until #122 sets the final policy»), #70 (`rate_limits`), #94 (session transfer codes), #99 (`invites`), #109 (account deletion after 7 days), #110 (requests, reports), #120 (push subscriptions and log), #74 (alerts).

## Decisions
1. **One retention runner** (прийнято за дорученням Pasha): `packages/server/src/retention/` with a list of rules `{ name, table, where, batch }`, run daily by the server (single runner via a Postgres advisory lock, so a second machine later does not double-run), deleting in batches of 1 000 per transaction with a time budget per run; counts per rule go to logs and metrics; a rule that fails 2 days in a row raises the #74 alert. #69's guest cleanup moves into this runner unchanged.
2. **Terms** (the table goes to `docs/privacy/retention.md`, input for the privacy policy and #123):
   | Data | Term | Then |
   | --- | --- | --- |
   | `journal`, `snapshots` of a match | 30 days after `finished_at` (or after `abandoned`) | rows deleted; `matches`, `match_seats`, `match_results` stay as the summary |
   | Guest user without any `match_seats` row | 7 days after creation | user and sessions deleted (#69) |
   | Guest user with matches, inactive | 13 months after last activity **(прийнято за дорученням Pasha)** | deleted like an account (seats `user_id` → null) |
   | Account after «Видалити акаунт» | 7 days (#109) | hard delete through the #109 registry |
   | Analytics raw events | 13 months | deleted; daily counters and aggregates without `user_pid` stay |
   | `rate_limits`, expired sessions, session transfer codes, used/expired invites | 1 day after expiry | deleted |
   | Friend requests decided or expired | 30 days after the decision | deleted (the 14-day re-request rule only needs 14) |
   | Reports | 12 months after closing | deleted |
   | `push_log` | 30 days | deleted; dead subscriptions on 404/410 at once (#120) |
   | Backups (#75) | daily 35 days, monthly 12 months | R2 lifecycle; deleted data can live in backups up to 12 months — stated in the privacy draft, question for the lawyer |
3. **Summary is complete without the journal**: before deleting a match's journal the rule checks `match_results` rows exist for all seats (the #111 job ran); if not, it runs the meta job first or skips and alerts. The profile history shows «лише підсумок» after 30 days (#116); dispute replays (D82) are possible only within 30 days — written in `docs/privacy/retention.md` and the support runbook.
4. **Journal delete vs append-only**: the #62 trigger blocks UPDATE only; this rule is the only code path that deletes journal rows, and a test proves a normal room path cannot delete them (the DB role used by rooms has no DELETE on `journal` — if a separate role is too much for MVP, a test greps the code for `delete(journal)` outside `retention/`).
5. **Dry run**: `pnpm --filter @rollisle/server retention --dry-run` prints counts per rule without deleting (for ops and the first production run).

## Acceptance criteria
- [ ] DB tests with a fake clock for every row of the terms table: rows older than the term are deleted, younger rows stay; batches respect the size; the advisory lock prevents a parallel second run.
- [ ] A match finished 31 days ago loses journal and snapshot but keeps `matches`, `match_seats`, `match_results`; one finished 29 days ago keeps everything; a match without `match_results` is not stripped (meta job runs first).
- [ ] Guests: 8-day-old guest without seats deleted; with a seat kept; guest inactive 13 months deleted with seats nulled.
- [ ] No code outside `retention/` deletes from `journal` (test).
- [ ] `docs/privacy/retention.md` with the table, the backup note and the dispute-replay note.
- [ ] Dry-run command prints counts and deletes nothing.

## Must not change
- Engine; journal format; #62 trigger (UPDATE stays blocked); match summaries.

## How to verify
```
pnpm lint && pnpm typecheck
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
```
`/security-review` before the PR.

## Risks
- Terms not set by the spec (inactive guests, reports, analytics 13 months) are placeholders for the lawyer (#123); changing one is a one-line rule edit.

## Depends on
#63, #69, #111.
