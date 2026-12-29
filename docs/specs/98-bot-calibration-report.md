# 98 · Bot calibration report

Written by `pnpm --filter @rollisle/bots calibrate --gate` (issue #98). Bots config **1.8.0**, 2026-12-29. Randomness: crypto.randomInt.

Stand-ins (benchmark only, `packages/bots/src/sim/`): newcomer = `newbie` (hints 60/70%, accepts from 1.2×); after the first game = `newbie` with `POST_FIRST_GAME` (hints 80/85%, accepts from 1.1×). A stand-in decides in 20 s per purchase (0.4 of it per roll, 0.75 per card, as in #59); room bots act in 2 s (server `BOT_DELAY_MS`). The measured seat rotates. Pass = the point estimate is inside the band and the 95% interval overlaps it.

Not the room: a 40-min room plays about 74 rounds against about 59 here (the room plays animations faster than the D236 clock table), and there is no trade gate (D25), so the exploiter cells (Z, W) overstate the threat; code audit r5 measured the exploiter vs 3 intermediate at 14.8% in the room against 33.5% here. After the first game vs 3 intermediate agreed: 26.5% in the room, I1 here.

| cell | table | N | share, % | 95% interval | target | result |
|---|---|---|---|---|---|---|
| E1 | newcomer vs 3 easy, «Перша гра» room timing, 20 min, Builder; stand-in wins | 1600 | 38.4 | 36.0–40.8 | 35–45 | pass |
| I1 | after the first game vs 3 intermediate, 4 players, 40 min, normal tempo; stand-in wins | 6400 | 28.7 | 27.6–29.8 | 25–30 | pass |
| I2 | after the first game vs 1 intermediate, duel, 40 min, normal tempo; stand-in wins | 1600 | 45.7 | 43.2–48.1 | report only | – |
| M1 | medium vs the exploiter, duel, 40 min, bots 8 s (criterion of #37); medium bot wins | 1600 | 50.6 | 48.2–53.1 | ≥40 | pass |
| B3 | after the first game vs 2 intermediate, 3 players, 40 min; no level built | 1600 | 1.4 | 0.9–2.0 | 0–10 | pass |
| B4 | after the first game vs 3 intermediate, 4 players, 40 min; no level built | 1600 | 5.4 | 4.3–6.5 | 0–10 | pass |
| B5 | after the first game vs 4 intermediate, 5 players, 40 min; no level built | 1600 | 6.8 | 5.5–8.0 | 0–10 | pass |
| I3 | after the first game vs 2 intermediate, 3 players, 40 min, normal tempo; stand-in wins | 1600 | 37.9 | 35.6–40.3 | report only | – |
| I4 | after the first game vs 3 intermediate, 4 players, 20 min, normal tempo; stand-in wins | 1600 | 27.6 | 25.4–29.8 | report only | – |
| X2 | «swapfit» (a decent cell plus cash for the third piece) vs 1 intermediate, 2 players, 40 min; stand-in wins | 1600 | 45.9 | 43.4–48.3 | 0–57 | pass |
| X4 | «swapfit» (a decent cell plus cash for the third piece) vs 3 intermediate, 4 players, 40 min; stand-in wins | 1600 | 28.9 | 26.7–31.1 | 0–32 | pass |
| Y3 | exploiter with a medium-level friend vs 1 easy, 3 players, 40 min; stand-in wins | 1600 | 61.3 | 58.9–63.6 | 0–64 | pass |
| Y4 | exploiter with a medium-level friend vs 2 easy, 4 players, 40 min; stand-in wins | 1600 | 48.8 | 46.4–51.3 | 0–58 | pass |
| Y5 | exploiter with a medium-level friend vs 3 easy, 5 players, 40 min; stand-in wins | 1600 | 43.3 | 40.9–45.7 | 0–55 | pass |
| Z3 | exploiter vs 2 intermediate, 3 players, 40 min; stand-in wins | 1600 | 42.1 | 39.7–44.5 | 0–56 | pass |
| Z4 | exploiter vs 3 intermediate, 4 players, 40 min; stand-in wins | 1600 | 33.1 | 30.8–35.4 | 0–45 | pass |
| Z5 | exploiter vs 4 intermediate, 5 players, 40 min; stand-in wins | 1600 | 23.6 | 21.5–25.6 | 0–36 | pass |
| C4 | after the first game vs 3 easy, 4 players, 40 min; no level built | 1600 | 5.2 | 4.1–6.3 | 0–15 | pass |
| D4 | two people after the first game vs 2 easy, 4 players, 40 min; no level built | 1600 | 5.9 | 4.7–7.0 | 0–15 | pass |
| D5 | two people after the first game vs 3 easy, 5 players, 40 min; no level built | 1600 | 7.9 | 6.6–9.3 | 0–15 | pass |
| W4 | exploiter with a friend after the first game vs 2 easy, 4 players, 40 min; stand-in wins | 1600 | 75.5 | 73.4–77.6 | report only | – |
| N4 | a person who never offers a trade vs 3 easy, 4 players, 40 min; stand-in wins | 1600 | 14.8 | 13.0–16.5 | report only | – |
| T2 | 1 expert vs 1 medium, 2 players, 40 min, the experts' wins; expert bot wins | 1600 | 55.5 | 53.1–57.9 | ≥45 | pass |
| T3 | 2 expert vs 1 medium, 3 players, 40 min, the experts' wins; expert bot wins | 1600 | 92.1 | 90.7–93.4 | ≥70 | pass |
| T4 | 3 expert vs 1 medium, 4 players, 40 min, the experts' wins; expert bot wins | 1600 | 96.1 | 95.1–97.0 | ≥80 | pass |
| T5 | 4 expert vs 1 medium, 5 players, 40 min, the experts' wins; expert bot wins | 1600 | 96.4 | 95.5–97.3 | ≥84 | pass |
| P4 | after the first game vs 3 expert, 4 players, 40 min; stand-in wins | 1600 | 3.2 | 2.3–4.0 | report only | – |
| K4 | exploiter vs 3 expert, 4 players, 40 min; stand-in wins | 1600 | 17.6 | 15.8–19.5 | 0–30 | pass |
| G4 | after the first game vs 3 expert, 4 players, 40 min; no level built | 1600 | 0.1 | 0.0–0.3 | 0–10 | pass |

## Frozen parameters

```json
{
  "version": "1.8.0",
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
  },
  "expert": {
    "cautious": {
      "buyReserve": 100,
      "buildReserve": 200,
      "riskBp": 10000,
      "bidReserve": 0,
      "redeemReserve": 200,
      "tradeReserve": 50,
      "pairBp": 4000,
      "bidCapBp": 10000,
      "ownGroupBp": 3500,
      "blockBp": 2500,
      "bidNoiseBp": 500,
      "piecePriceBp": 14500,
      "secondPieceBp": 0,
      "swaps": true,
      "rivalGainBp": 13000,
      "tradeMargin": 90,
      "personPauseRounds": 4,
      "leverage": false,
      "jailPayUntilRound": 8,
      "cardReserve": 400
    },
    "trader": {
      "buyReserve": 0,
      "buildReserve": 80,
      "riskBp": 6000,
      "bidReserve": 0,
      "redeemReserve": 250,
      "tradeReserve": 50,
      "pairBp": 4000,
      "bidCapBp": 10000,
      "ownGroupBp": 5000,
      "blockBp": 2500,
      "bidNoiseBp": 500,
      "piecePriceBp": 14500,
      "secondPieceBp": 12500,
      "swaps": true,
      "rivalGainBp": 9000,
      "tradeMargin": 15,
      "personPauseRounds": 1,
      "leverage": true,
      "jailPayUntilRound": 12,
      "cardReserve": 200
    },
    "builder": {
      "buyReserve": 0,
      "buildReserve": 40,
      "riskBp": 3500,
      "bidReserve": 0,
      "redeemReserve": 250,
      "tradeReserve": 50,
      "pairBp": 4000,
      "bidCapBp": 10000,
      "ownGroupBp": 8000,
      "blockBp": 2500,
      "bidNoiseBp": 500,
      "piecePriceBp": 14500,
      "secondPieceBp": 0,
      "swaps": true,
      "rivalGainBp": 10000,
      "tradeMargin": 40,
      "personPauseRounds": 3,
      "leverage": true,
      "jailPayUntilRound": 20,
      "cardReserve": 200
    }
  }
}
```
