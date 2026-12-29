/**
 * Ledger hints in analytics (issue 100, texts-v1 §10 `hint_shown` / `hint_action`, spec §13: L04 and L06 initiation
 * ≥50%). Each hint message arrives once, so its arrival is the show; a press of its button is the action.
 */
import { useEffect, useRef } from 'react';
import type { EventProps, HintMessage } from '@rollisle/protocol';
import { analytics } from '../analytics/instance.ts';
import type { RoomSession } from '../net/session.ts';
import { onHintAction } from './hintAction.ts';

type HintProps = EventProps<'hint_shown'>;
/** StrictMode runs effects twice: each hint message is counted once. */
const counted = new WeakSet<HintMessage>();
type Presence = RoomSession['presence'];

/** first_game by its mark; solo when every other seat is a lobby bot; otherwise a room with people. */
export function hintMode(
  firstGame: boolean,
  presence: Presence,
  me: number | null,
): HintProps['mode'] {
  if (firstGame) return 'first_game';
  if (presence === null) return 'room';
  const others = presence.seats.filter((s) => s.seat !== me);
  return others.length > 0 && others.every((s) => s.control === 'bot') ? 'solo' : 'room';
}

export function hintProps(
  hint: HintMessage,
  mode: HintProps['mode'],
  presence: Presence,
): HintProps {
  switch (hint.concept) {
    case 'L04': {
      const b = hint.params.button;
      if (b === null) return { concept: 'L04', has_button: false, mode };
      const human = presence?.seats.find((s) => s.seat === b.target)?.control === 'human';
      return {
        concept: 'L04',
        has_button: true,
        mode,
        target: human ? 'human' : 'bot',
        draft: b.kind === 'cash' ? 'cash' : 'swap',
      };
    }
    case 'L06':
    case 'L11':
      return { concept: hint.concept, has_button: hint.params.button !== null, mode };
    case 'L08':
      return { concept: 'L08', has_button: true, mode };
    default:
      return { concept: hint.concept, has_button: false, mode };
  }
}

/** `off`: a challenge (spec §25 З950), which stays out of the statistics. */
export function useHintAnalytics(session: RoomSession, firstGame: boolean, off = false): void {
  const hint = session.hint;
  // Read at the moment of the show or press, so a later presence change does not count the hint again.
  const seats = useRef({ presence: session.presence, me: session.welcome?.seat ?? null });
  seats.current = { presence: session.presence, me: session.welcome?.seat ?? null };

  useEffect(() => {
    if (hint === null || off) return;
    const props = (): HintProps => {
      const { presence, me } = seats.current;
      return hintProps(hint, hintMode(firstGame, presence, me), presence);
    };
    if (!counted.has(hint)) {
      counted.add(hint);
      analytics().track('hint_shown', props());
    }
    return onHintAction((a) => {
      if (a.from !== 'card') analytics().track('hint_action', props());
    });
  }, [hint, firstGame, off]);
}
