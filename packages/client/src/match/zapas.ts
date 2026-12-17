/**
 * «Запас» next to each avatar and the banner when it runs low or out (#66; D179, D219, D250; texts-v1 glossary 20,
 * `ui.banner.bankLow`, `ui.banner.spareOut`). Values come from the room's last `timers` message.
 */
import type { RoomSession } from '../net/session.ts';

type Timers = NonNullable<RoomSession['timers']>;

/** «Запас» under a minute: the banner warns of the turn budget that comes next (server ZAPAS_LOW_MS). */
export const ZAPAS_LOW_MS = 60_000;

/** m:ss, rounded down to whole seconds. */
export function zapasText(ms: number): string {
  const sec = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/** «Запас» per seat, ms; empty in a match without timers. */
export function zapasBySeat(timers: Timers | null): ReadonlyMap<number, number> {
  return new Map((timers?.zapas ?? []).map((z) => [z.seat, z.msLeft]));
}

/** The banner for the viewer's own «Запас», with `{sec}` = the room's turn budget (D219, D250); null = none. */
export function zapasBanner(
  timers: Timers | null,
  me: number | null,
): { key: 'ui.banner.bankLow' | 'ui.banner.spareOut'; sec: number } | null {
  if (timers === null || me === null) return null;
  const left = zapasBySeat(timers).get(me);
  const budget = timers.turnBudgetMs ?? null;
  if (left === undefined || budget === null) return null;
  const sec = Math.round(budget / 1000);
  if (left <= 0) return { key: 'ui.banner.spareOut', sec };
  if (left < ZAPAS_LOW_MS) return { key: 'ui.banner.bankLow', sec };
  return null;
}
