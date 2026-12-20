/**
 * Queue slot of each event per animation mode (#89): the motion table `T[mode]` and `hopTotal` of prototype v3.1.
 * «Швидкі» = `T.fast` (the prototype wins over UX v2's ×0.5, design audit R2-4 H1–H2); «Менше руху» = fades of 200 ms
 * and no hops; «Без анімацій» = the final state at once.
 */
import type { GameEvent } from '../events/eventQueue.ts';
import { FADE_MS, LEAVE_MS, TIMING, hopTotal, type MotionMode } from './timing.ts';

export function durationMs(e: GameEvent, mode: MotionMode): number {
  const t = TIMING[mode];
  switch (e.type) {
    case 'DICE_ROLLED':
      return t.dice;
    case 'MOVED':
      // «Менше руху»: no hops, the token fades in on its arrival cell (motion-engine-requirements item 3).
      return mode === 'reduced' ? FADE_MS : hopTotal(e.payload.steps, mode);
    case 'PROPERTY_BOUGHT':
      return t.buy;
    case 'UPGRADE_BUILT':
    case 'UPGRADE_SOLD':
      return t.build;
    case 'MONEY':
      return e.payload.from !== null && e.payload.to !== null ? t.rent : 0;
    case 'CARD_DRAWN':
    case 'GLOBAL_DRAWN':
      return t.card;
    case 'BANKRUPT':
    case 'SURRENDERED':
      // Island plan I-M1: the token melts away before the next event plays.
      return LEAVE_MS[mode];
    default:
      return 0;
  }
}
