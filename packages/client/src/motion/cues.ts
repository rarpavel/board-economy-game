/**
 * What the camera does on each played event (#88 decisions 3 and 6, spec §13 «Камера», D28). Own turn: the camera
 * moves to the token while the dice roll, follows the hops at zoom 1.6 and stays there while the player decides; it
 * goes back to the whole board when another seat's turn starts. Others' turns never zoom.
 */
import type { GameEvent } from '../events/eventQueue.ts';
import { LONG_MOVE_FROM, ZOOM, ZOOM_LONG } from './timing.ts';

export type CameraCue =
  | { readonly kind: 'focus'; readonly seat: number; readonly zoom: number }
  | { readonly kind: 'follow'; readonly seat: number; readonly zoom: number }
  | { readonly kind: 'overview' }
  | null;

/** Zoom of an own move of `cells`: lower for long moves, so the path stays in the frame (motion-engine-requirements item 1). */
export function zoomFor(cells: number): number {
  return cells >= LONG_MOVE_FROM ? ZOOM_LONG : ZOOM;
}

export function cameraCue(e: GameEvent, me: number | null): CameraCue {
  switch (e.type) {
    case 'TURN_STARTED':
      return e.payload.seat === me ? null : { kind: 'overview' };
    case 'DICE_ROLLED':
      // The roll's sum is the move in most turns, so the camera zooms once, not in and then partly out.
      return e.payload.seat === me
        ? { kind: 'focus', seat: me, zoom: zoomFor(e.payload.dice[0] + e.payload.dice[1]) }
        : null;
    case 'MOVED':
      return e.payload.seat === me
        ? { kind: 'follow', seat: me, zoom: zoomFor(e.payload.steps) }
        : null;
    case 'MATCH_ENDED':
      return { kind: 'overview' };
    default:
      return null;
  }
}
