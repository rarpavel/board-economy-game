export const PACKAGE_NAME = '@rollisle/engine';
export { ENGINE_VERSION } from './version.ts';

export type * from './types/config.ts';
export type * from './types/state.ts';
export type * from './types/actions.ts';
export type * from './types/result.ts';
export type * from './types/events.ts';
export { PLAYER_ACTION_TYPES, SYSTEM_ACTION_TYPES } from './types/actions.ts';
export { REJECT_CODES } from './types/result.ts';
export { isBalance, isMoney } from './money.ts';
export { reduce, reject } from './reduce.ts';
export {
  CORE_CONFIG_VERSION,
  createRulesetConfig,
  MAX_LIMIT_MIN,
  MAX_SEATS,
  MIN_LIMIT_MIN,
  MIN_SEATS,
  startCashStepPerSeat,
} from './config.ts';
export { capitalOf } from './capital.ts';
export { project } from './project.ts';
export type { PileSizes, ProjectedInterrupt, ProjectedState, Viewer } from './project.ts';
export { projectEvents } from './events.ts';
