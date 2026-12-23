import type { AnySfxId, SfxId } from '../audio/ids.ts';

/** Countdown to a server deadline (engine-draft §5, D85): `msLeft` is relative, and the client ends ~300 ms early. */
export const EARLY_MS = 300;

/** Milliseconds left at `now`, for a deadline received with `msLeft` at `receivedAt` (same clock). */
export function msRemaining(msLeft: number, receivedAt: number, now: number): number {
  return Math.max(0, msLeft - EARLY_MS - (now - receivedAt));
}

/** Fraction of the ring still full, 0–1. */
export function ringFraction(remaining: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, remaining / total));
}

/** Sound of a timer's last seconds (#91): own decision «warn» for 5 s, auction «tick» for 3 s. */
export type TimerSound = 'warn' | 'tick';
const SOUND_FROM: Readonly<Record<TimerSound, number>> = { warn: 5, tick: 3 };

/** The effect for second `sec` shown on a timer with `sound`, or null. */
export function timerSound(sound: TimerSound, sec: number): SfxId | null {
  if (sec <= 0 || sec > SOUND_FROM[sound]) return null;
  return sound === 'warn' ? 'sfx.timer.warn' : 'sfx.auction.tick';
}

/** Sound audit H2 (D316): the viewer's own warning climbs a fourth for its last seconds. */
export const WARN_LAST_SEC = 2;

/** What the ring plays for second `sec`: `timerSound`, with the own warning's last seconds a tone higher. */
export function timerCue(sound: TimerSound, sec: number): AnySfxId | null {
  const id = timerSound(sound, sec);
  return id === 'sfx.timer.warn' && sec <= WARN_LAST_SEC ? 'sfx.island.timer.last' : id;
}

/**
 * Re-audit r5 u4 L6 (r4 L6): the ring's number. With «Запас» it ran to raw seconds («330»); from a minute on it reads
 * as minutes and seconds («5:30»), as the match clock does.
 */
export function ringLabel(sec: number): string {
  if (sec < 60) return String(sec);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
