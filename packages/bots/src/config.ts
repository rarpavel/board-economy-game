/**
 * Frozen bot parameters (issue #98, spec §12, D133, D214). Every bot level reads its numbers from here; a change of
 * any number is a new `BOTS_CONFIG_VERSION`, recorded with each match so a dispute replay knows the bots.
 * `pnpm --filter @rollisle/bots calibrate --gate` measures this config against the targets and writes
 * docs/specs/98-bot-calibration-report.md; `config.test.ts` checks the report names these exact numbers.
 */
import type { EasyParams } from './easy.ts';
import type { MediumParams } from './medium.ts';
import type { BotLevel } from './types.ts';

export const BOTS_CONFIG_VERSION = '1.7.0';

const MEDIUM: MediumParams = Object.freeze({
  buyReserve: 100,
  buildReserve: 150,
  bidReserve: 60,
  redeemReserve: 300,
  tradeReserve: 200,
  bidCapBp: 9000,
  bidNoiseBp: 1000,
  capAtNominal: false,
  piecePriceBp: 14500,
  sellPriceBp: 14500,
  noSaleToLeader: false,
  // Spec §25 З100, D360 (code audit r2 H1, H2): a group piece goes for cash to any buyer with the other two pieces,
  // never to a seat that already holds a full group; a swap is a cell that covers the whole price or completes one of
  // our groups. The #163 parity (`parityWithHumans`) also stopped bots selling to each other once a person sat down.
  noSaleToGroupOwner: true,
  groupCashSale: 'always',
  swapCoverBp: 10000,
  offersToHumans: true,
  jailPayUntilRound: 10,
  cardReserve: 300,
});

export interface BotsConfig {
  readonly version: string;
  readonly easy: EasyParams;
  /** Spec §12: as medium, but no trade offers to humans first, reserve 200, never above the nominal. */
  readonly intermediate: MediumParams;
  readonly medium: MediumParams;
}

export const BOTS_CONFIG: BotsConfig = Object.freeze({
  version: BOTS_CONFIG_VERSION,
  easy: Object.freeze({
    reserve: 250,
    acceptTradeBp: 12000,
    newcomerSalePct: 55,
    // Spec §25 З190 (D450): at a table with two or more people it trades by the intermediate bot's rules.
    peopleSale: 'medium',
    // Spec §25 З195 (D455): it builds the first level and buys the last piece of a group from a bot at 1.45×, so a
    // table with easy bots is no longer left without buildings (code audit r4 M2: 41.5% of solo matches).
    buildUpTo: 1,
    botBuyBp: 14500,
  }),
  intermediate: Object.freeze({
    ...MEDIUM,
    // #98 calibration. Config 1.2.0 (I1 ≈26% → 27.6–29.6%) held back building (300 left), bids (0.8 of its value) and
    // «Затримка» (never paid) while nobody at a table with a person completed a group. Spec §25 З100 (D360): with
    // group sales back, the person won 32.9% (target 25–30), so it builds with 150 left, bids up to 0.9 (still never
    // above the nominal) and pays to leave «Затримка» up to round 10, like the medium bot. Spec §25 З197 (D457, #846):
    // I1 stood at 29.7% on the edge of 25–30 and failed a third of gate runs, so it builds with 110 left, bids up to
    // 1.3 of its value (still never above the nominal) with ±5% noise and pays to leave «Затримка» up to round 30:
    // I1 ≈28%. The reserve 200 (§12) and its piece prices (1.45×) stay: 1.47× drops I1 to 8%, 1.40× lifts it to 56%.
    buyReserve: 200,
    buildReserve: 110,
    bidReserve: 200,
    tradeReserve: 200,
    bidCapBp: 13000,
    bidNoiseBp: 500,
    capAtNominal: true,
    offersToHumans: false,
    jailPayUntilRound: 30,
  }),
  medium: MEDIUM,
});

export const BOT_LEVELS: readonly BotLevel[] = ['easy', 'intermediate', 'medium'];
