export const PACKAGE_NAME = '@rollisle/bots';

export type { Bot, BotInput, BotLevel, ClientIntent, Decision, Rng, Table } from './types.ts';
export { createEasyBot, EASY_DEFAULTS, type EasyParams } from './easy.ts';
export { createIntermediateBot, INTERMEDIATE_DEFAULTS } from './intermediate.ts';
export { createMediumBot, MEDIUM_DEFAULTS, type MediumParams } from './medium.ts';
export {
  isLegal,
  legalOptions,
  minBid,
  pendingDecisions,
  probeChance,
  toAction,
  type Chance,
  type Pending,
} from './legal.ts';
export { drawChance } from './sim/chance.ts';
export { ANIM, DECISION_CAP_SEC, defaultSettings, ROLE_IDS, runMatch } from './sim/match.ts';
export type { MatchRun, MatchSetup } from './sim/match.ts';
