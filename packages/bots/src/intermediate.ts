/**
 * Intermediate bot (spec v9 §12 «🔵 Проміжний бот»): the medium bot, but it never offers a trade to a human first,
 * keeps a reserve of 200 and never bids above the nominal. Every number is a parameter, to be calibrated on the
 * engine so that a player after «Перша гра» wins ~25–30% (D214, harness #39).
 */
import { createMediumLikeBot, MEDIUM_DEFAULTS, type MediumParams } from './medium.ts';
import type { Bot } from './types.ts';

export const INTERMEDIATE_DEFAULTS: MediumParams = {
  ...MEDIUM_DEFAULTS,
  buyReserve: 200,
  buildReserve: 200,
  bidReserve: 200,
  tradeReserve: 200,
  capAtNominal: true,
  offersToHumans: false,
};

export function createIntermediateBot(params: Partial<MediumParams> = {}): Bot {
  return createMediumLikeBot('intermediate', { ...INTERMEDIATE_DEFAULTS, ...params });
}
