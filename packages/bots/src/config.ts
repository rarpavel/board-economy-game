/**
 * Frozen bot parameters (issue #98, spec §12, D133, D214). Every bot level reads its numbers from here; a change of
 * any number is a new `BOTS_CONFIG_VERSION`, recorded with each match so a dispute replay knows the bots.
 * `pnpm --filter @rollisle/bots calibrate --gate` measures this config against the targets and writes
 * docs/specs/98-bot-calibration-report.md; `config.test.ts` checks the report names these exact numbers.
 */
import type { EasyParams } from './easy.ts';
import type { MediumParams } from './medium.ts';
import type { BotLevel } from './types.ts';

export const BOTS_CONFIG_VERSION = '1.2.0';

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
  noSaleToGroupOwner: false,
  groupCashSale: 'parityWithHumans',
  swapCoverBp: 6700,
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
  easy: Object.freeze({ reserve: 250, acceptTradeBp: 12000, newcomerSalePct: 55 }),
  intermediate: Object.freeze({
    ...MEDIUM,
    buyReserve: 200,
    // #98 calibration (I1 ≈26% → 27.6–29.6%): builds only with 300 left, bids up to 0.8 of its value (still never above
    // the nominal), never pays to leave «Затримка» (a pass is still used).
    buildReserve: 300,
    bidReserve: 200,
    tradeReserve: 200,
    bidCapBp: 8000,
    capAtNominal: true,
    offersToHumans: false,
    jailPayUntilRound: 0,
  }),
  medium: MEDIUM,
});

export const BOT_LEVELS: readonly BotLevel[] = ['easy', 'intermediate', 'medium'];
