/**
 * Queue slot of each event per animation mode (#89): the motion table `T[mode]` and `hopTotal` of prototype v3.1.
 * «Швидкі» = `T.fast` (the prototype wins over UX v2's ×0.5, design audit R2-4 H1–H2); «Менше руху» = fades of 200 ms
 * and no hops; «Без анімацій» = the final state at once.
 */
import type { GameEvent } from '../events/eventQueue.ts';
import {
  DROP_MS,
  DROP_STAGGER_MS,
  FADE_MS,
  LEAP_MS,
  LEAVE_MS,
  TIMING,
  hopTotal,
  type MotionMode,
} from './timing.ts';

/**
 * A move made by a card (island plan I-M7): the engine emits it right after the card's CARD_RESOLVED for the same seat
 * (rules/cards.ts), while a move by the dice follows DICE_ROLLED.
 */
export function isCardMove(prev: GameEvent | null, e: GameEvent): boolean {
  return (
    e.type === 'MOVED' && prev?.type === 'CARD_RESOLVED' && prev.payload.seat === e.payload.seat
  );
}

/** The tokens' entrance at the start of a match: `n` tokens dropping one after another. */
export function dropTotal(n: number, mode: MotionMode): number {
  if (mode === 'none' || n <= 0) return 0;
  if (mode === 'reduced') return FADE_MS;
  const total = DROP_MS + (n - 1) * DROP_STAGGER_MS;
  return mode === 'fast' ? Math.round(total / 2) : total;
}

/** `prev` = the event played just before `e` (a card move is told from a walk by it). */
export function durationMs(e: GameEvent, mode: MotionMode, prev: GameEvent | null = null): number {
  const t = TIMING[mode];
  switch (e.type) {
    case 'DICE_ROLLED':
      return t.dice;
    case 'MOVED':
      // Island plan I-M7: a card move is one leap, whatever the distance.
      if (isCardMove(prev, e)) return LEAP_MS[mode];
      // «Менше руху»: no hops, the token fades in on its arrival cell (motion-engine-requirements item 3).
      return mode === 'reduced' ? FADE_MS : hopTotal(e.payload.steps, mode);
    case 'PROPERTY_BOUGHT':
      return t.buy;
    case 'UPGRADE_BUILT':
      return t.build;
    case 'UPGRADE_SOLD':
      // Re-audit r6 i3 L1: a run of sales (a surrender or a bankruptcy takes every level down) goes at half the slot;
      // nine levels one by one held the results for 5.5 s.
      return prev?.type === 'UPGRADE_SOLD' ? Math.round(t.build / 2) : t.build;
    case 'MONEY':
      return e.payload.from !== null && e.payload.to !== null ? t.rent : 0;
    case 'CARD_DRAWN':
    case 'GLOBAL_DRAWN':
      return t.card;
    case 'JAILED':
      // Island plan I-M7: the token leaps to «Затримка» instead of appearing there.
      return LEAP_MS[mode];
    case 'ROLES_RESOLVED':
      return dropTotal(e.payload.roles.filter((r) => r !== null).length, mode);
    case 'BANKRUPT':
    case 'SURRENDERED':
      // Island plan I-M1: the token melts away before the next event plays.
      return LEAVE_MS[mode];
    default:
      return 0;
  }
}
