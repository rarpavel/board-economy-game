export const PACKAGE_NAME = '@rollisle/engine';

export type * from './types/config.ts';
export type * from './types/state.ts';
export type * from './types/actions.ts';
export type * from './types/result.ts';
export { PLAYER_ACTION_TYPES, SYSTEM_ACTION_TYPES } from './types/actions.ts';
export { REJECT_CODES } from './types/result.ts';
export { isBalance, isMoney } from './money.ts';
export { reduce, reject } from './reduce.ts';
