# Data retention (#122)

How long Rollisle keeps each kind of personal data and what deletes it. Input for the privacy policy (spec §16а, D88, D93) and the lawyer (#123). Terms marked **placeholder** are not set by the spec: they are conservative defaults (прийнято за дорученням Pasha) for the lawyer to confirm; changing one is a one-line edit in `packages/server/src/retention/rules.ts` and in this table.

## Terms

| Data                                                                        | Term                                                                                             | Then                                                                                  | Job                                               |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Match journal (`journal`) and latest snapshot (`snapshots`)                 | 30 days after the match finished or was abandoned                                                | rows deleted; `matches`, `match_seats`, `match_results` stay as the summary           | retention rules `journal`, `snapshots`            |
| Guest without any match                                                     | 7 days after creation                                                                            | user and sessions deleted                                                             | rule `guestsWithoutMatches` (was the #69 cleanup) |
| Guest with matches, inactive                                                | 13 months after the last activity (the user row, a session, a match it sat in) — **placeholder** | user, sessions and XP deleted; its seats and results stay without the user link (D90) | rule `inactiveGuests`                             |
| Expired sessions, expired verification values (session transfer codes, #94) | 1 day after expiry                                                                               | deleted                                                                               | rules `expiredSessions`, `expiredVerifications`   |
| Rate-limit counters (`rate_limits`, hold an IP or a user id)                | 1 day after their window ends                                                                    | deleted                                                                               | hourly prune (#70)                                |
| Account after «Видалити акаунт»                                             | 7 days                                                                                           | hard delete                                                                           | #109, when built                                  |
| Analytics raw events                                                        | 13 months — **placeholder**                                                                      | deleted; daily counters without `user_pid` stay                                       | #100, when built                                  |
| Used or expired invites                                                     | 1 day after expiry                                                                               | deleted                                                                               | #99, when built                                   |
| Friend requests, decided or expired                                         | 30 days after the decision                                                                       | deleted                                                                               | #110, when built                                  |
| Reports                                                                     | 12 months after closing — **placeholder**                                                        | deleted                                                                               | #110, when built                                  |
| Push log                                                                    | 30 days; dead subscriptions at once on 404/410                                                   | deleted                                                                               | #120, when built                                  |
| Backups (#75)                                                               | daily 35 days, monthly 12 months                                                                 | R2 lifecycle                                                                          | —                                                 |

**Backups.** Deleted data can live on in encrypted backups for up to 12 months (monthly dumps). The privacy policy must say so; question for the lawyer whether this needs a separate statement.

**Dispute replays.** A dispute replay with the stored engine version (D82) needs the journal, so it is possible only within 30 days after the match. After that the profile history shows «лише підсумок» (#116) and support can answer from `match_results` only. Support runbook: ask for the match within 30 days.

**Summary first.** A finished match keeps its journal past 30 days until its summary exists (`match_results` written, the #111 meta job done). Such matches are counted as «blocked» in the run log and the dry run, and the run sends the Sentry ops event `retention.blocked`; a meta job that failed needs an operator.

## How it runs

- One server process a day (lease row in `retention_state`, so a second machine never runs it twice; checked hourly, run when the last run is over 23 h old). Batches of 1 000 rows per transaction, 5 minutes per run, match data first; what is left goes on the next day.
- Counts per rule go to the log and to `retention_deleted_total{rule}` (/metrics). A rule that fails on two runs in a row sends the Sentry ops event `retention.failed` (docs/ops/README.md).
- Only this runner deletes journal rows (the #62 trigger blocks UPDATE; a test checks the code base).
- Dry run, prints counts and deletes nothing: `DATABASE_URL=… pnpm --filter @rollisle/server retention --dry-run`. Run it before the first production run.
