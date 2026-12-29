export const PACKAGE_NAME = '@rollisle/bots';

export type {
  Bot,
  BotInput,
  BotLevel,
  BotStyle,
  ClientIntent,
  Decision,
  Rng,
  Table,
} from './types.ts';
export {
  BOT_LEVELS,
  BOT_STYLES,
  BOTS_CONFIG,
  BOTS_CONFIG_VERSION,
  type BotsConfig,
} from './config.ts';
export { createExpertBot, type ExpertParams } from './expert.ts';
export { dealStyles } from './styles.ts';
export { createBot } from './create.ts';
export {
  effectiveBotLevel,
  LADDER_LOSSES_DOWN,
  LADDER_START,
  nextLadder,
  type LadderState,
} from './ladder.ts';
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
export { botMoment, globalMoment, rollMoment } from './moment.ts';
export { drawChance } from './sim/chance.ts';
export {
  ANIM,
  DECISION_CAP_SEC,
  defaultSettings,
  replayJournal,
  ROLE_IDS,
  runMatch,
  TEMPOS,
} from './sim/match.ts';
export type { MatchRun, MatchSetup, SeatTime, Tempo } from './sim/match.ts';
export { createExploiterBot } from './sim/exploiter.ts';
export { createNewbieBot, POST_FIRST_GAME } from './sim/newbie.ts';
export { createGiver, createTaker, type GiverParams, type TakerParams } from './sim/people.ts';
export { createSubstituteBot, type SubstituteBot, type SubstituteMove } from './substitute.ts';
export { cashQuote, swapQuote, type QuoteInput } from './quote.ts';
