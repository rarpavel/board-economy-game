/**
 * Waiting-room settings (#68, spec §12 «Налаштування кімнати», D122): choices the host gets and the honest real-time
 * estimate per tempo (texts-v1 §4.13, §6.2 `{room.realMin}`, D254).
 */
import {
  LIMIT_STEP_MIN,
  MAX_LIMIT_MIN,
  MAX_RESERVE_SEC,
  MAX_STEP_SEC,
  MIN_LIMIT_MIN,
  MIN_STEP_SEC,
  type RoomSettingsInput,
} from '@rollisle/protocol';

/** D254 tempo factors: real minutes ≈ limit × factor, rounded to 5 min. */
export const REAL_FACTOR = { normal: 1.5, learn: 2.45, calm: 2.3 } as const;

/** `{room.realMin}` for the effective settings; the slower tempo wins when both are on. */
export function realMin(
  s: Pick<RoomSettingsInput, 'limitMin' | 'calmPace' | 'learningPace'>,
): number {
  const factor = Math.max(
    REAL_FACTOR.normal,
    s.calmPace ? REAL_FACTOR.calm : 0,
    s.learningPace ? REAL_FACTOR.learn : 0,
  );
  return Math.round((s.limitMin * factor) / 5) * 5;
}

/**
 * Group 3 M3 (scenario audit r1): the «Запас» a seat starts with, so the room shows the same number the match does
 * (reserve + time bank, server `matchSetup`: bank = limit / (2 × seats), ×2 in a slow tempo).
 */
export function startZapasMs(
  s: Pick<RoomSettingsInput, 'limitMin' | 'reserveSec' | 'calmPace' | 'learningPace'>,
  seats: number,
): { reserveMs: number; bankMs: number } {
  const slow = s.learningPace || s.calmPace;
  const bankMs = Math.floor((s.limitMin * 60_000) / (2 * Math.max(1, seats))) * (slow ? 2 : 1);
  return { reserveMs: s.reserveSec * 1000, bankMs };
}

const range = (lo: number, hi: number, step: number): number[] =>
  Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => lo + i * step);

/** Values offered in the selects (ux-spec-v2 §6.2: limit in steps of 5 min). */
export const LIMIT_CHOICES = range(MIN_LIMIT_MIN, MAX_LIMIT_MIN, LIMIT_STEP_MIN);
export const STEP_CHOICES = range(MIN_STEP_SEC, MAX_STEP_SEC, 15);
export const RESERVE_CHOICES = range(0, MAX_RESERVE_SEC, 30);

/** A value that is not in the list (set by create options or learning) is still shown. */
export function withValue(choices: readonly number[], value: number): number[] {
  return choices.includes(value) ? [...choices] : [...choices, value].sort((a, b) => a - b);
}
