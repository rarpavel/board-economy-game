# 98 · Bot calibration report

Written by `pnpm --filter @rollisle/bots calibrate --gate` (issue #98). Bots config **1.5.0**, 2026-12-27. Randomness: crypto.randomInt.

Stand-ins (benchmark only, `packages/bots/src/sim/`): newcomer = `newbie` (hints 60/70%, accepts from 1.2×); after the first game = `newbie` with `POST_FIRST_GAME` (hints 80/85%, accepts from 1.1×). A stand-in decides in 20 s per purchase (0.4 of it per roll, 0.75 per card, as in #59); room bots act in 2 s (server `BOT_DELAY_MS`). The measured seat rotates. Pass = the point estimate is inside the band and the 95% interval overlaps it.

| cell | table | N | share, % | 95% interval | target | result |
|---|---|---|---|---|---|---|
| E1 | newcomer vs 3 easy, «Перша гра» room timing, 20 min, Builder; stand-in wins | 1600 | 40.5 | 38.1–42.9 | 35–45 | pass |
| I1 | after the first game vs 3 intermediate, 4 players, 40 min, normal tempo; stand-in wins | 1600 | 28.2 | 26.0–30.4 | 25–30 | pass |
| I2 | after the first game vs 1 intermediate, duel, 40 min, normal tempo; stand-in wins | 1600 | 47.9 | 45.4–50.3 | report only | – |
| M1 | medium vs the exploiter, duel, 40 min, bots 8 s (criterion of #37); medium bot wins | 1600 | 52.0 | 49.6–54.4 | ≥40 | pass |
| B3 | after the first game vs 2 intermediate, 3 players, 40 min; no level built | 1600 | 2.1 | 1.4–2.8 | 0–10 | pass |
| B4 | after the first game vs 3 intermediate, 4 players, 40 min; no level built | 1600 | 4.8 | 3.8–5.9 | 0–10 | pass |
| B5 | after the first game vs 4 intermediate, 5 players, 40 min; no level built | 1600 | 4.9 | 3.9–6.0 | 0–10 | pass |
| I3 | after the first game vs 2 intermediate, 3 players, 40 min, normal tempo; stand-in wins | 1600 | 37.8 | 35.4–40.2 | report only | – |
| I4 | after the first game vs 3 intermediate, 4 players, 20 min, normal tempo; stand-in wins | 1600 | 29.8 | 27.6–32.1 | report only | – |
| X2 | «swapfit» (a decent cell plus cash for the third piece) vs 1 intermediate, 2 players, 40 min; stand-in wins | 1600 | 51.3 | 48.9–53.8 | 0–57 | pass |
| X4 | «swapfit» (a decent cell plus cash for the third piece) vs 3 intermediate, 4 players, 40 min; stand-in wins | 1600 | 28.6 | 26.4–30.8 | 0–32 | pass |
| Y3 | exploiter with a medium-level friend vs 1 easy, 3 players, 40 min; stand-in wins | 1600 | 61.7 | 59.3–64.1 | 0–64 | pass |
| Y4 | exploiter with a medium-level friend vs 2 easy, 4 players, 40 min; stand-in wins | 1600 | 50.9 | 48.4–53.3 | 0–58 | pass |
| Y5 | exploiter with a medium-level friend vs 3 easy, 5 players, 40 min; stand-in wins | 1600 | 44.2 | 41.8–46.6 | 0–55 | pass |
| Z3 | exploiter vs 2 intermediate, 3 players, 40 min; stand-in wins | 1600 | 46.9 | 44.5–49.4 | 0–56 | pass |
| Z4 | exploiter vs 3 intermediate, 4 players, 40 min; stand-in wins | 1600 | 32.2 | 29.9–34.5 | 0–45 | pass |
| Z5 | exploiter vs 4 intermediate, 5 players, 40 min; stand-in wins | 1600 | 21.8 | 19.8–23.8 | 0–36 | pass |

## Frozen parameters

```json
{
  "version": "1.5.0",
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
