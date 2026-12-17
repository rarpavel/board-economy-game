/**
 * What the camera does on each played event (#88 decisions 3 and 6, spec §13 «Камера», D28). Own turn: the camera
 * moves to the token while the dice roll, follows the hops at zoom 1.6 and stays there while the player decides; it
 * goes back to the whole board when another seat's turn starts. Others' turns never zoom.
 */
import type { GameEvent } from '../events/eventQueue.ts';

export type CameraCue =
  | { readonly kind: 'focus'; readonly seat: number }
  | { readonly kind: 'follow'; readonly seat: number }
  | { readonly kind: 'overview' }
  | null;

export function cameraCue(e: GameEvent, me: number | null): CameraCue {
  switch (e.type) {
    case 'TURN_STARTED':
      return e.payload.seat === me ? null : { kind: 'overview' };
    case 'DICE_ROLLED':
      return e.payload.seat === me ? { kind: 'focus', seat: me } : null;
    case 'MOVED':
      return e.payload.seat === me ? { kind: 'follow', seat: me } : null;
    case 'MATCH_ENDED':
      return { kind: 'overview' };
    default:
      return null;
  }
}
