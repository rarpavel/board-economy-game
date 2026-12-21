/**
 * The own turn and others' turns as the match plays them (UI redesign G2, audit game feel H1/H2): the «Твій хід» banner
 * and a short buzz when the viewer's TURN_STARTED is played, and the seat that is «думає…» while a bot's turn runs.
 * Driven by played events, not by the state: the state runs ahead while the board still hops the last move.
 */
import type { GameEvent } from '../events/eventQueue.ts';

/** How long the «Твій хід» banner stays (it fades out over its last fifth). */
export const TURN_BANNER_MS = 1600;
/** The buzz at the start of the own turn, when vibration is on. */
export const TURN_HAPTIC_MS = 20;

export interface TurnCueState {
  /** Counts the own turns played: a new value shows the banner again. 0 = none yet. */
  readonly own: number;
  /** The seat whose turn is playing, when it is not the viewer's; null on the viewer's turn or with none. */
  readonly other: number | null;
}

export const NO_TURN_CUE: TurnCueState = { own: 0, other: null };

/** The cue after a played event; the same object when nothing changed. */
export function nextTurnCue(cue: TurnCueState, e: GameEvent, me: number | null): TurnCueState {
  if (e.type === 'TURN_STARTED') {
    const seat = e.payload.seat;
    if (me !== null && seat === me) return { own: cue.own + 1, other: null };
    return cue.other === seat ? cue : { ...cue, other: seat };
  }
  if (e.type === 'MATCH_ENDED') return cue.other === null ? cue : { ...cue, other: null };
  return cue;
}

/**
 * After events were dropped unplayed (a jump, a welcome's full state): the turn is `seat`'s, as the state says. Coming
 * from another seat's turn onto the viewer's own, the banner shows; a fresh join on the own turn shows none.
 */
export function resyncTurnCue(
  cue: TurnCueState,
  seat: number | null,
  me: number | null,
): TurnCueState {
  if (seat === null) return cue.other === null ? cue : { ...cue, other: null };
  if (me !== null && seat === me) {
    return cue.other === null ? cue : { own: cue.own + 1, other: null };
  }
  return cue.other === seat ? cue : { ...cue, other: seat };
}

/** Seat controls that think on their own: a bot and a bot standing in for a player who left. */
export function thinks(control: string | undefined): boolean {
  return control === 'bot' || control === 'substitute';
}
