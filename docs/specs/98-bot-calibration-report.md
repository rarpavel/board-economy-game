# 98 · Bot calibration report

Written by `pnpm --filter @rollisle/bots calibrate --gate` (issue #98). Bots config **1.7.0**, 2026-12-27. Randomness: crypto.randomInt.

Stand-ins (benchmark only, `packages/bots/src/sim/`): newcomer = `newbie` (hints 60/70%, accepts from 1.2×); after the first game = `newbie` with `POST_FIRST_GAME` (hints 80/85%, accepts from 1.1×). A stand-in decides in 20 s per purchase (0.4 of it per roll, 0.75 per card, as in #59); room bots act in 2 s (server `BOT_DELAY_MS`). The measured seat rotates. Pass = the point estimate is inside the band and the 95% interval overlaps it.

Not the room: a 40-min room plays about 74 rounds against about 59 here (the room plays animations faster than the D236 clock table), and there is no trade gate (D25), so the exploiter cells (Z, W) overstate the threat; code audit r5 measured the exploiter vs 3 intermediate at 14.8% in the room against 33.5% here. After the first game vs 3 intermediate agreed: 26.5% in the room, I1 here.

| cell | table | N | share, % | 95% interval | target | result |
|---|---|---|---|---|---|---|
| E1 | newcomer vs 3 easy, «Перша гра» room timing, 20 min, Builder; stand-in wins | 1600 | 39.1 | 36.7–41.5 | 35–45 | pass |
| I1 | after the first game vs 3 intermediate, 4 players, 40 min, normal tempo; stand-in wins | 6400 | 27.8 | 26.7–28.8 | 25–30 | pass |
| I2 | after the first game vs 1 intermediate, duel, 40 min, normal tempo; stand-in wins | 1600 | 46.4 | 43.9–48.8 | report only | – |
| M1 | medium vs the exploiter, duel, 40 min, bots 8 s (criterion of #37); medium bot wins | 1600 | 50.8 | 48.4–53.3 | ≥40 | pass |
| B3 | after the first game vs 2 intermediate, 3 players, 40 min; no level built | 1600 | 1.3 | 0.8–1.9 | 0–10 | pass |
| B4 | after the first game vs 3 intermediate, 4 players, 40 min; no level built | 1600 | 4.5 | 3.5–5.5 | 0–10 | pass |
| B5 | after the first game vs 4 intermediate, 5 players, 40 min; no level built | 1600 | 6.1 | 4.9–7.2 | 0–10 | pass |
| I3 | after the first game vs 2 intermediate, 3 players, 40 min, normal tempo; stand-in wins | 1600 | 37.3 | 34.9–39.7 | report only | – |
| I4 | after the first game vs 3 intermediate, 4 players, 20 min, normal tempo; stand-in wins | 1600 | 27.6 | 25.4–29.8 | report only | – |
| X2 | «swapfit» (a decent cell plus cash for the third piece) vs 1 intermediate, 2 players, 40 min; stand-in wins | 1600 | 48.1 | 45.6–50.5 | 0–57 | pass |
| X4 | «swapfit» (a decent cell plus cash for the third piece) vs 3 intermediate, 4 players, 40 min; stand-in wins | 1600 | 28.2 | 26.0–30.5 | 0–32 | pass |
| Y3 | exploiter with a medium-level friend vs 1 easy, 3 players, 40 min; stand-in wins | 1600 | 60.1 | 57.7–62.5 | 0–64 | pass |
| Y4 | exploiter with a medium-level friend vs 2 easy, 4 players, 40 min; stand-in wins | 1600 | 45.9 | 43.5–48.4 | 0–58 | pass |
| Y5 | exploiter with a medium-level friend vs 3 easy, 5 players, 40 min; stand-in wins | 1600 | 38.4 | 36.1–40.8 | 0–55 | pass |
| Z3 | exploiter vs 2 intermediate, 3 players, 40 min; stand-in wins | 1600 | 44.2 | 41.8–46.6 | 0–56 | pass |
| Z4 | exploiter vs 3 intermediate, 4 players, 40 min; stand-in wins | 1600 | 30.1 | 27.9–32.4 | 0–45 | pass |
| Z5 | exploiter vs 4 intermediate, 5 players, 40 min; stand-in wins | 1600 | 22.6 | 20.6–24.7 | 0–36 | pass |
| C4 | after the first game vs 3 easy, 4 players, 40 min; no level built | 1600 | 5.4 | 4.3–6.5 | 0–15 | pass |
| D4 | two people after the first game vs 2 easy, 4 players, 40 min; no level built | 1600 | 6.8 | 5.6–8.0 | 0–15 | pass |
| D5 | two people after the first game vs 3 easy, 5 players, 40 min; no level built | 1600 | 7.7 | 6.4–9.0 | 0–15 | pass |
| W4 | exploiter with a friend after the first game vs 2 easy, 4 players, 40 min; stand-in wins | 1600 | 76.6 | 74.5–78.6 | report only | – |
| N4 | a person who never offers a trade vs 3 easy, 4 players, 40 min; stand-in wins | 1600 | 13.9 | 12.2–15.6 | report only | – |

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
