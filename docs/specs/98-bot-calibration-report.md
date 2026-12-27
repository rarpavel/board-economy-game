# 98 · Bot calibration report

Written by `pnpm --filter @rollisle/bots calibrate --gate` (issue #98). Bots config **1.4.0**, 2026-12-27. Randomness: crypto.randomInt.

Stand-ins (benchmark only, `packages/bots/src/sim/`): newcomer = `newbie` (hints 60/70%, accepts from 1.2×); after the first game = `newbie` with `POST_FIRST_GAME` (hints 80/85%, accepts from 1.1×). A stand-in decides in 20 s per purchase (0.4 of it per roll, 0.75 per card, as in #59); room bots act in 2 s (server `BOT_DELAY_MS`). The measured seat rotates. Pass = the point estimate is inside the band and the 95% interval overlaps it.

| cell | table | N | share, % | 95% interval | target | result |
|---|---|---|---|---|---|---|
| E1 | newcomer vs 3 easy, «Перша гра» room timing, 20 min, Builder; stand-in wins | 1600 | 39.3 | 36.9–41.6 | 35–45 | pass |
| I1 | after the first game vs 3 intermediate, 4 players, 40 min, normal tempo; stand-in wins | 1600 | 30.0 | 27.8–32.2 | 25–30 | pass |
| I2 | after the first game vs 1 intermediate, duel, 40 min, normal tempo; stand-in wins | 1600 | 48.3 | 45.9–50.8 | report only | – |
| M1 | medium vs the exploiter, duel, 40 min, bots 8 s (criterion of #37); medium bot wins | 1600 | 51.7 | 49.2–54.1 | ≥40 | pass |
| B3 | after the first game vs 2 intermediate, 3 players, 40 min; no level built | 1600 | 2.1 | 1.4–2.8 | 0–10 | pass |
| B4 | after the first game vs 3 intermediate, 4 players, 40 min; no level built | 1600 | 4.7 | 3.7–5.7 | 0–10 | pass |
| B5 | after the first game vs 4 intermediate, 5 players, 40 min; no level built | 1600 | 5.8 | 4.6–6.9 | 0–10 | pass |
| I3 | after the first game vs 2 intermediate, 3 players, 40 min, normal tempo; stand-in wins | 1600 | 41.8 | 39.3–44.2 | report only | – |
| I4 | after the first game vs 3 intermediate, 4 players, 20 min, normal tempo; stand-in wins | 1600 | 29.9 | 27.7–32.2 | report only | – |
| X2 | «swapfit» (a decent cell plus cash for the third piece) vs 1 intermediate, 2 players, 40 min; stand-in wins | 1600 | 47.4 | 44.9–49.8 | 0–57 | pass |
| X4 | «swapfit» (a decent cell plus cash for the third piece) vs 3 intermediate, 4 players, 40 min; stand-in wins | 1600 | 28.6 | 26.3–30.8 | 0–32 | pass |
| Y3 | exploiter with a medium-level friend vs 1 easy, 3 players, 40 min; stand-in wins | 1600 | 60.8 | 58.4–63.1 | 0–64 | pass |
| Y4 | exploiter with a medium-level friend vs 2 easy, 4 players, 40 min; stand-in wins | 1600 | 52.3 | 49.9–54.8 | 0–58 | pass |
| Y5 | exploiter with a medium-level friend vs 3 easy, 5 players, 40 min; stand-in wins | 1600 | 45.9 | 43.5–48.4 | 0–55 | pass |

## Frozen parameters

```json
{
  "version": "1.4.0",
  "easy": {
    "reserve": 250,
    "acceptTradeBp": 12000,
    "newcomerSalePct": 55,
    "peopleSale": "medium"
  },
  "intermediate": {
    "buyReserve": 200,
    "buildReserve": 150,
    "bidReserve": 200,
    "redeemReserve": 300,
    "tradeReserve": 200,
    "bidCapBp": 9000,
    "bidNoiseBp": 1000,
    "capAtNominal": true,
    "piecePriceBp": 14500,
    "sellPriceBp": 14500,
    "noSaleToLeader": false,
    "noSaleToGroupOwner": true,
    "groupCashSale": "always",
    "swapCoverBp": 10000,
    "offersToHumans": false,
    "jailPayUntilRound": 10,
    "cardReserve": 300
  },
  "medium": {
    "buyReserve": 100,
    "buildReserve": 150,
    "bidReserve": 60,
    "redeemReserve": 300,
    "tradeReserve": 200,
    "bidCapBp": 9000,
    "bidNoiseBp": 1000,
    "capAtNominal": false,
    "piecePriceBp": 14500,
    "sellPriceBp": 14500,
    "noSaleToLeader": false,
    "noSaleToGroupOwner": true,
    "groupCashSale": "always",
    "swapCoverBp": 10000,
    "offersToHumans": true,
    "jailPayUntilRound": 10,
    "cardReserve": 300
  }
}
```
