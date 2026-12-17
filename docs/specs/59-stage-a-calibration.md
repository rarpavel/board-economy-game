# 59 · Stage A calibration on the TS engine

Report for issue #59 (spec §16в step 2: the deferred-decisions checklist; D214, D248, D251, D236, D140, D152, D163). Numbers come from the bot harness on the TS engine (`packages/bots`, #39), 17.12.2026. No rule changes are proposed; spec v9 stays as is (D188).

Reproduce: `pnpm --filter @rollisle/bots calibrate --matches 400` (≈ 15 min). Bots: medium, 8 s per decision. «People» tempo: 20 s (or 30, 45 s) per purchase, 0.4 of it per roll, 0.75 per card, as in the reference room (`tools/reference-engine/room.py`, mode `time2`; D136). With 400 matches one seat share has a standard error of ≈ 2 p.p. (4 players), so single cells that look off were re-run with 1600–2000 matches.

## Summary

| item | result on engine | reference / target | recommendation |
|---|---|---|---|
| Easy bot, «Перша гра» (D152, D133) | newcomer stand-in 40.1% (N 2400), 41.8% after #163 (N 1200) | 35–45% | **closed** by PR #159 (`newcomerSalePct` 55) |
| Traveler (D140), 4p 20 min | index 1.03 (N 2000) | 1.16 | **closed**, no change |
| Traveler, duel 30 min | index 1.16 (N 2000) | 1.16 | keep; in the band of the other roles in duels (0.81–1.17); watch in playtests |
| Duel 15 min, player who never builds (D214) | 45.5% (−4.5 p.p.) | +4.2…+4.7 | **closed**: building pays on the engine |
| Hardball 90 min, 3 players (D214) | 37.8% (+4.5 p.p.) | +17.3 | **closed** with the bot sale rule of #163 (PR #172) |
| Simple role for a newcomer (Р6-К7, D214) | +2.3 p.p. (20.3 vs 18.0%, newcomer stand-in vs 3 medium, 4p 40 min) | +2…5 | keep Р6-К7 |
| Seats on 15 / 20 / 40 / 90 min (D214, D248) | all cells within ±2.5 p.p. of fair at N 1600–2000 (table below) | 5p 20 min 18.7–23.1, duel 48.1/51.9 | **closed**, no change |
| Slow tables (D248, D251) | turns finished by defaults 0.0–0.4% at 20–30 s; 54% at 45 s | trigger: >10% at 30 s | trigger **not met**: keep bank = limit ÷ (2 × players) and D219 |
| Animation table and rounds (D236, D4-M6) | 40 min, people 20 s: 68.3 / 49.8 / 37.9 / 30.6 rounds on 2–5 players; overlapped rolls 79.9 / 61.1 / 48.1 / 38.9 | §11 bots 68 / 50 / 38 / 31 | keep D236 on the server until the client's overlapped turn is measured (step 4); then a change list (below) |
| D163 bot behaviour | bots follow the reference (r5_v5 / r6), #36–#38; sale rules D96, D242, #163 | — | **closed**; substitute-bot «bid to nominal» belongs to the room (#43) |
| D15 swipe roll, D63 hint initiations, 40-min default for rooms with newcomers | not measurable in a simulator | prototype / 5 matches with friends | open for the friends playtest of step 2; keep current defaults until data |

## Seats, rounds and roles by limit (people 20 s, 400 matches per cell)

| players | limit | seats, % | rounds | clock / real, min | roles (index) |
|---|---|---|---|---|---|
| players | limit | seats, % | rounds | clock / real, min | roles (index) |
|---|---|---|---|---|---|
| 2 | 15 | 56.8 / 43.3 | 27.1 | 15.6 / 22.8 | buil 1.21, nego 1.00, auct 0.90, logi 1.03, fina 0.89, trav 0.93 |
| 3 | 15 | 29.0 / 36.0 / 35.0 | 18.3 | 15.7 / 22.8 | buil 1.08, nego 0.83, auct 1.04, logi 0.96, fina 0.82, trav 1.30 |
| 4 | 15 | 25.8 / 25.5 / 24.8 / 24.0 | 14.0 | 15.9 / 22.8 | buil 1.20, nego 0.99, auct 0.91, logi 0.82, fina 0.99, trav 1.09 |
| 5 | 15 | 20.3 / 17.8 / 21.8 / 20.3 / 20.0 | 11.4 | 16.0 / 21.8 | buil 1.15, nego 0.82, auct 1.12, logi 0.89, fina 1.09, trav 0.95 |
| 2 | 20 | 52.5 / 47.5 | 36.0 | 20.6 / 29.3 | buil 1.05, nego 1.01, auct 0.91, logi 0.95, fina 1.07, trav 1.02 |
| 3 | 20 | 32.5 / 36.8 / 30.8 | 24.3 | 20.8 / 29.3 | buil 1.15, nego 0.96, auct 0.89, logi 1.01, fina 1.04, trav 0.95 |
| 4 | 20 | 21.0 / 27.0 / 23.8 / 28.2 | 18.6 | 20.9 / 28.8 | buil 1.10, nego 0.91, auct 0.82, logi 0.97, fina 1.04, trav 1.14 |
| 5 | 20 | 19.5 / 19.3 / 19.0 / 19.5 / 22.8 | 15.2 | 20.9 / 27.6 | buil 1.08, nego 0.99, auct 1.05, logi 0.77, fina 1.13, trav 0.99 |
| 2 | 40 | 46.8 / 53.3 | 68.9 | 38.7 / 53.5 | buil 1.09, nego 0.80, auct 1.01, logi 0.99, fina 0.98, trav 1.15 |
| 3 | 40 | 35.0 / 34.0 / 31.0 | 50.1 | 40.3 / 56.0 | buil 1.32, nego 1.05, auct 0.86, logi 0.85, fina 0.83, trav 1.08 |
| 4 | 40 | 26.5 / 26.8 / 27.5 / 19.3 | 37.9 | 40.8 / 53.1 | buil 0.92, nego 0.94, auct 0.90, logi 0.93, fina 1.05, trav 1.25 |
| 5 | 40 | 18.0 / 22.0 / 20.8 / 20.0 / 19.3 | 30.6 | 40.9 / 51.0 | buil 0.99, nego 1.05, auct 1.05, logi 1.01, fina 0.79, trav 1.11 |
| 2 | 90 | 52.3 / 47.8 | 121.9 | 67.1 / 86.4 | buil 0.93, nego 0.88, auct 1.06, logi 1.00, fina 0.98, trav 1.15 |
| 3 | 90 | 30.5 / 37.3 / 32.3 | 108.7 | 75.6 / 99.3 | buil 1.05, nego 0.82, auct 1.00, logi 1.09, fina 0.92, trav 1.13 |
| 4 | 90 | 29.5 / 23.3 / 25.5 / 21.8 | 97.3 | 85.4 / 106.9 | buil 0.92, nego 0.88, auct 1.05, logi 1.02, fina 1.01, trav 1.12 |
| 5 | 90 | 25.5 / 19.3 / 21.3 / 17.8 / 16.3 | 82.5 | 89.1 / 108.5 | buil 1.05, nego 1.01, auct 1.06, logi 0.92, fina 0.91, trav 1.04 |


Re-runs with more matches for the cells that looked off: duel 15 min 50.2 / 49.8 (N 2000); 3p 15 min 33.8 / 32.7 / 33.6 (N 2000); 4p 40 min 25.5 / 27.2 / 23.5 / 23.8 (N 2000); 5p 90 min 19.9 / 22.2 / 19.7 / 19.3 / 19.0 (N 1600); 4p 20 min bot tempo 25.8 / 26.3 / 23.0 / 25.0 (N 2000). Role indices per cell rest on ≈ 270 appearances per role (4p), so a single 1.2–1.3 is noise; the confirmed values are Traveler 1.03 (4p 20 min), 1.16 (duel 30 min), Builder 1.01–1.10.

## Slow tables (D248, D251), 4 players 40 min unless noted

| table | turns finished by defaults | timeouts before the roll | real time ÷ limit |
|---|---|---|---|
| 20 s | 0.0% | 0.0% | 1.32 |
| 30 s | 0.4% | 0.0% | 1.51 |
| 30 s, 5 players | 0.1% | 0.0% | 1.45 |
| 30 s, duel | 0.1% | 0.0% | 1.59 |
| 45 s | 53.9% | 52.5% | 1.65 |

The model charges every decision in full, as the reference. A table of 45 s per purchase runs out of «Запас» and plays on the 12-s turn budget (D219), which is the intended behaviour; the real time stays under 2.5 × limit, so the emergency (D220) never fires.

## Animation table (D236, D4-M6)

Rounds per 40-min match, people 20 s:

| players | D236: roll 4 s, card 3, end 1, camera 1 | overlap: roll 2.2 s, camera 0 |
|---|---|---|
| 2 | 68.3 | 79.9 |
| 3 | 49.8 | 61.1 |
| 4 | 37.9 | 48.1 |
| 5 | 30.6 | 38.9 |

The overlapped table follows the design audit (D4-M6: rolls ≈ 5.4 instead of 10 min per 40-min match on 4 players; turn target 2.9–3.1 s, H1). It gives 23–27% more rounds in the same clock. Recommendation: keep D236 in the server table (#42) now; when the client ships the overlapped turn (step 4), measure it and update the table.

Change list for that update (D188, needs approval at step 4): server animation table roll 4 → measured value (≈ 2.2 s), camera 1 → 0 s; §11 round numbers from this report; balance re-run with `calibrate`. Estimate 0.5 week.

## Not covered by the simulator

- D15 (roll by swipe or tap, «tap only» setting), D63 (share of hint initiations, tune the bot if <50%), the 40-min default for rooms with newcomers (switch to 20 min if <70% finish): need the 5 matches with friends of step 2. Defaults stay as in spec v9 until then.
- Real people are slower on some decisions and faster on others than the model; the D251 trigger should be re-checked on server logs of the friends playtest (share of turns the room finishes by defaults).
