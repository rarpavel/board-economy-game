# 98 · Bot calibration report

Written by `pnpm --filter @rollisle/bots calibrate --gate` (issue #98). Bots config **1.7.0**, 2026-12-27. Randomness: crypto.randomInt.

Stand-ins (benchmark only, `packages/bots/src/sim/`): newcomer = `newbie` (hints 60/70%, accepts from 1.2×); after the first game = `newbie` with `POST_FIRST_GAME` (hints 80/85%, accepts from 1.1×). A stand-in decides in 20 s per purchase (0.4 of it per roll, 0.75 per card, as in #59); room bots act in 2 s (server `BOT_DELAY_MS`). The measured seat rotates. Pass = the point estimate is inside the band and the 95% interval overlaps it.

| cell | table | N | share, % | 95% interval | target | result |
|---|---|---|---|---|---|---|
| E1 | newcomer vs 3 easy, «Перша гра» room timing, 20 min, Builder; stand-in wins | 1600 | 39.3 | 36.9–41.7 | 35–45 | pass |
| I1 | after the first game vs 3 intermediate, 4 players, 40 min, normal tempo; stand-in wins | 6400 | 28.4 | 27.3–29.5 | 25–30 | pass |
| I2 | after the first game vs 1 intermediate, duel, 40 min, normal tempo; stand-in wins | 1600 | 48.3 | 45.8–50.7 | report only | – |
| M1 | medium vs the exploiter, duel, 40 min, bots 8 s (criterion of #37); medium bot wins | 1600 | 50.1 | 47.6–52.5 | ≥40 | pass |
| B3 | after the first game vs 2 intermediate, 3 players, 40 min; no level built | 1600 | 2.4 | 1.7–3.2 | 0–10 | pass |
| B4 | after the first game vs 3 intermediate, 4 players, 40 min; no level built | 1600 | 4.4 | 3.4–5.4 | 0–10 | pass |
| B5 | after the first game vs 4 intermediate, 5 players, 40 min; no level built | 1600 | 6.8 | 5.5–8.0 | 0–10 | pass |
| I3 | after the first game vs 2 intermediate, 3 players, 40 min, normal tempo; stand-in wins | 1600 | 38.0 | 35.6–40.4 | report only | – |
| I4 | after the first game vs 3 intermediate, 4 players, 20 min, normal tempo; stand-in wins | 1600 | 29.3 | 27.0–31.5 | report only | – |
| X2 | «swapfit» (a decent cell plus cash for the third piece) vs 1 intermediate, 2 players, 40 min; stand-in wins | 1600 | 48.0 | 45.6–50.4 | 0–57 | pass |
| X4 | «swapfit» (a decent cell plus cash for the third piece) vs 3 intermediate, 4 players, 40 min; stand-in wins | 1600 | 26.8 | 24.6–28.9 | 0–32 | pass |
| Y3 | exploiter with a medium-level friend vs 1 easy, 3 players, 40 min; stand-in wins | 1600 | 60.0 | 57.6–62.4 | 0–64 | pass |
| Y4 | exploiter with a medium-level friend vs 2 easy, 4 players, 40 min; stand-in wins | 1600 | 48.9 | 46.4–51.3 | 0–58 | pass |
| Y5 | exploiter with a medium-level friend vs 3 easy, 5 players, 40 min; stand-in wins | 1600 | 42.4 | 40.0–44.9 | 0–55 | pass |
| Z3 | exploiter vs 2 intermediate, 3 players, 40 min; stand-in wins | 1600 | 42.9 | 40.5–45.4 | 0–56 | pass |
| Z4 | exploiter vs 3 intermediate, 4 players, 40 min; stand-in wins | 1600 | 29.9 | 27.6–32.1 | 0–45 | pass |
| Z5 | exploiter vs 4 intermediate, 5 players, 40 min; stand-in wins | 1600 | 24.6 | 22.5–26.7 | 0–36 | pass |
| C4 | after the first game vs 3 easy, 4 players, 40 min; no level built | 1600 | 4.4 | 3.4–5.4 | 0–15 | pass |
| D4 | two people after the first game vs 2 easy, 4 players, 40 min; no level built | 1600 | 7.4 | 6.1–8.7 | 0–15 | pass |
| D5 | two people after the first game vs 3 easy, 5 players, 40 min; no level built | 1600 | 7.6 | 6.3–8.9 | 0–15 | pass |
| W4 | exploiter with a friend after the first game vs 2 easy, 4 players, 40 min; stand-in wins | 1600 | 77.4 | 75.3–79.4 | report only | – |

## Frozen parameters

```json
{
  "version": "1.7.0",
  "easy": {
    "reserve": 250,
    "acceptTradeBp": 12000,
    "newcomerSalePct": 55,
    "peopleSale": "medium",
    "buildUpTo": 1,
    "botBuyBp": 14500
  },
  "intermediate": {
    "buyReserve": 200,
    "buildReserve": 110,
    "bidReserve": 200,
    "redeemReserve": 300,
    "tradeReserve": 200,
    "bidCapBp": 13000,
    "bidNoiseBp": 500,
    "capAtNominal": true,
    "piecePriceBp": 14500,
    "sellPriceBp": 14500,
    "noSaleToLeader": false,
    "noSaleToGroupOwner": true,
    "groupCashSale": "always",
    "swapCoverBp": 10000,
    "offersToHumans": false,
    "jailPayUntilRound": 30,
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
