/** One bot of a level with the frozen parameters of config.ts (#98); the room should create bots through this. */
import { createEasyBot } from './easy.ts';
import { createExpertBot } from './expert.ts';
import { createIntermediateBot } from './intermediate.ts';
import { createMediumBot } from './medium.ts';
import type { Bot, BotLevel, BotStyle } from './types.ts';

/** `style`: the expert bot's character (spec §25 З901); the other levels have none. */
export function createBot(level: BotLevel, style?: BotStyle): Bot {
  if (level === 'expert') return createExpertBot(style);
  if (level === 'medium') return createMediumBot();
  if (level === 'intermediate') return createIntermediateBot();
  return createEasyBot();
}
