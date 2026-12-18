/**
 * «Грати» sheet (#93 decision 2): the last choice, «Проти ботів» or «З друзями», remembered on the device.
 */
export type PlayChoice = 'bots' | 'friends';

export const PLAY_CHOICE_KEY = 'rl.play';

export function loadPlayChoice(storage: Pick<Storage, 'getItem'>): PlayChoice | null {
  try {
    const v = storage.getItem(PLAY_CHOICE_KEY);
    return v === 'bots' || v === 'friends' ? v : null;
  } catch {
    return null;
  }
}

export function savePlayChoice(storage: Pick<Storage, 'setItem'>, choice: PlayChoice): void {
  try {
    storage.setItem(PLAY_CHOICE_KEY, choice);
  } catch {
    // Private mode or a full quota: the choice is just not remembered.
  }
}

/** Seats of a solo room: the player and 1–4 bots. */
export const MIN_BOTS = 1;
export const MAX_BOTS = 4;
export const DEFAULT_BOTS = 3;

/** Room options the solo start sends as the host before «Старт» (#68 settings). */
export interface SoloOptions {
  readonly noTimers: boolean;
  readonly calmPace: boolean;
}
