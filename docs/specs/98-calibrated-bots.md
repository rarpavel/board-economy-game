# 98 · Calibrated bots: easy 35–45% newcomer wins, intermediate 25–30%

Issue #98 (stage C, gate criterion). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes (D188): only bot parameters move.

## Goal
Bot parameters are tuned on the TS engine and the real room timing so that a newcomer wins 35–45% of «Перша гра» against easy bots and a player after the first game wins 25–30% against intermediate bots; the parameters are frozen in a versioned config, recorded with each match, and a harness report shows the targets met.

## Context
- Spec §12 «Боти» (easy D133, intermediate 🔵 «~25–30% after the first game», medium criterion ≥40% vs the exploiter), D152, D214, D248; MVP plan stage C «Готово, коли».
- docs/specs/59-stage-a-calibration.md (easy closed at 40.1–41.8% with `newcomerSalePct` 55, PR 159/#163; simulator time model; standard error ≈2 p.p. at 400 matches).
- Code: `packages/bots/src/{easy,intermediate,medium}.ts`, `sim/` (`simulate`, `calibrate`, `newbie.ts` stand-in with hints, `exploiter.ts`), server `room-bots.ts`, #95 preset timing («Без таймерів» clock, D224), #96 hints.

## Decisions
1. **Stand-ins** (прийнято за дорученням Pasha): «newcomer» = `newbie` stand-in as is (hints followed 60/70%). «Player after the first game» = `newbie` with hint following raised to 80/85% and `acceptTradeBp` 11 000 (`postFirstGame` preset of the stand-in, benchmark only). Both stand-ins stay in `sim/`, never in the room.
2. **Cells to meet** (each ≥1 600 matches, so a seat share has SE ≈1 p.p.):
   | cell | table | target |
   | --- | --- | --- |
   | E1 | newcomer vs 3 easy, «Перша гра» preset timing (20 min, human no timers, bots 2 s, #95) | 35–45% |
   | I1 | post-first-game vs 3 intermediate, 4 players, 40 min, learning tempo off | 25–30% |
   | I2 | same, 2 players (duel), 40 min | report only |
   | M1 | exploiter vs 3 medium (existing criterion) | medium ≥40% (unchanged) |
3. **Simulator time model**: add tempo `firstGameRoom` that mirrors the room's «Без таймерів» clock (counts only bot turns and animations, D224) next to the existing `firstGame` (real time); E1 uses `firstGameRoom`.
4. **Tuning knobs** only inside bot params (`EASY_DEFAULTS`, `INTERMEDIATE_DEFAULTS`: reserve, auction ceiling, sale chance, accept ratios), never engine numbers. If no parameter set meets a target without breaking §12 behaviour descriptions (e.g. intermediate «не пропонує людині обмінів першим, тримає резерв 200, не йде вище номіналу»), stop and report: that would be a spec change (D188), not a tuning.
5. **Freeze**: `packages/bots/src/config.ts` exports `BOTS_CONFIG_VERSION` (semver) and the frozen params; `createBot` reads only from it. The server writes `bots_version` next to `engine_version` on the match row (migration, extra care) so a dispute replay knows the bots.
6. **Report**: `pnpm --filter @rollisle/bots calibrate --gate` writes `docs/specs/98-bot-calibration-report.md` (cells, N, share, 95% interval, params, version, date). CI does not run it (≈30 min); a unit test checks the frozen params equal the ones named in the report.

## Acceptance criteria
- [ ] `postFirstGame` stand-in and `firstGameRoom` tempo with unit tests.
- [ ] Report file shows E1 in 35–45% and I1 in 25–30% with the 95% interval inside or overlapping the band and the point estimate inside it; M1 still ≥40%.
- [ ] `config.ts` with version; bots read params only from it; `bots_version` stored per match (DB test).
- [ ] Bot behaviour tests of #36–#38 still pass (descriptions of §12 hold).
- [ ] PR explains every param change and its effect size.

## Must not change
- Engine and rules (D188); medium bot criterion; the bot interface.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/bots test
pnpm --filter @rollisle/bots calibrate --gate
pnpm --filter @rollisle/server test
```

## Risks
- Stand-ins model people poorly; Gate C (#102, 5 strangers) is the real check. If playtests disagree, retune with a new `BOTS_CONFIG_VERSION`.

## Depends on
#97, #95, #96.
