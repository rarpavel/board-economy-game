/**
 * Intermediate bot (spec v9 §12 «🔵 Проміжний бот»): the medium bot, but it never offers a trade to a human first,
 * keeps a reserve of 200 and never bids above the nominal. Every number is a parameter, calibrated on the engine
 * so that a player after «Перша гра» wins ~25–30% (D214, #98; docs/specs/98-bot-calibration-report.md).
 */
import { BOTS_CONFIG } from './config.ts';
import { createMediumLikeBot, type MediumParams } from './medium.ts';
import type { Bot } from './types.ts';

/** Frozen in config.ts (#98). */
export const INTERMEDIATE_DEFAULTS: MediumParams = BOTS_CONFIG.intermediate;

export function createIntermediateBot(params: Partial<MediumParams> = {}): Bot {
  return createMediumLikeBot('intermediate', { ...INTERMEDIATE_DEFAULTS, ...params });
}
