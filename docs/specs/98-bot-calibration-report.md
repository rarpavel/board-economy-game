# 98 · Bot calibration report

Written by `pnpm --filter @rollisle/bots calibrate --gate` (issue #98). Bots config **1.3.0**, 2026-12-23. Randomness: crypto.randomInt.

Stand-ins (benchmark only, `packages/bots/src/sim/`): newcomer = `newbie` (hints 60/70%, accepts from 1.2×); after the first game = `newbie` with `POST_FIRST_GAME` (hints 80/85%, accepts from 1.1×). A stand-in decides in 20 s per purchase (0.4 of it per roll, 0.75 per card, as in #59); room bots act in 2 s (server `BOT_DELAY_MS`). The measured seat rotates. Pass = the point estimate is inside the band and the 95% interval overlaps it.

| cell | table | N | share, % | 95% interval | target | result |
|---|---|---|---|---|---|---|
| E1 | newcomer vs 3 easy, «Перша гра» room timing, 20 min, Builder; stand-in wins | 1600 | 38.7 | 36.3–41.1 | 35–45 | pass |
| I1 | after the first game vs 3 intermediate, 4 players, 40 min, normal tempo; stand-in wins | 1600 | 29.0 | 26.8–31.2 | 25–30 | pass |
| I2 | after the first game vs 1 intermediate, duel, 40 min, normal tempo; stand-in wins | 1600 | 48.9 | 46.4–51.3 | report only | – |
| M1 | medium vs the exploiter, duel, 40 min, bots 8 s (criterion of #37); medium bot wins | 1600 | 50.6 | 48.2–53.1 | ≥40 | pass |
| B3 | after the first game vs 2 intermediate, 3 players, 40 min; no level built | 1600 | 1.9 | 1.2–2.5 | 0–10 | pass |
| B4 | after the first game vs 3 intermediate, 4 players, 40 min; no level built | 1600 | 4.0 | 3.0–5.0 | 0–10 | pass |
| B5 | after the first game vs 4 intermediate, 5 players, 40 min; no level built | 1600 | 5.7 | 4.6–6.8 | 0–10 | pass |
| I3 | after the first game vs 2 intermediate, 3 players, 40 min, normal tempo; stand-in wins | 1600 | 41.1 | 38.7–43.5 | report only | – |
| I4 | after the first game vs 3 intermediate, 4 players, 20 min, normal tempo; stand-in wins | 1600 | 27.8 | 25.6–29.9 | report only | – |
| X2 | «swapfit» (a decent cell plus cash for the third piece) vs 1 intermediate, 2 players, 40 min; stand-in wins | 1600 | 47.3 | 44.8–49.7 | 0–57 | pass |
| X4 | «swapfit» (a decent cell plus cash for the third piece) vs 3 intermediate, 4 players, 40 min; stand-in wins | 1600 | 29.5 | 27.3–31.7 | 0–32 | pass |

## Frozen parameters

```json
{
  "version": "1.3.0",
  "easy": {
    "reserve": 250,
    "acceptTradeBp": 12000,
    "newcomerSalePct": 55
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
