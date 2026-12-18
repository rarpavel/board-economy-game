/** One bot of a level with the frozen parameters of config.ts (#98); the room should create bots through this. */
import { createEasyBot } from './easy.ts';
import { createIntermediateBot } from './intermediate.ts';
import { createMediumBot } from './medium.ts';
import type { Bot, BotLevel } from './types.ts';

export function createBot(level: BotLevel): Bot {
  if (level === 'medium') return createMediumBot();
  if (level === 'intermediate') return createIntermediateBot();
  return createEasyBot();
}
