/**
 * Scenario audit r1 group 3 M1: the journal of one who comes back (reload, drop, new tab) is rebuilt from the room's
 * last events (`history`) with the same lines a live match writes: the spoken line (as the journal writes it) and
 * the event's own line. Nothing is spoken, toasted or played again.
 */
import type { WireEvent } from '@rollisle/protocol';
import { announcement, announcementSeat, journalSay } from '../plan/announce.ts';
import type { JournalLine } from '../plan/PlanLayer.tsx';
import { journalLine, journalSeat, type JournalContext } from './journal.ts';

export interface HistoryContext extends JournalContext {
  /** The viewer's seat, null for a spectator. */
  readonly me: number | null;
}

/** The journal lines of `events` (oldest first), newest first as the journal holds them, at most `max`. */
export function historyJournal(
  events: readonly WireEvent[],
  c: HistoryContext,
  max: number,
): JournalLine[] {
  const lines: Omit<JournalLine, 'id'>[] = [];
  let dice: readonly [number, number] | null = null;
  for (const e of events) {
    if (e.type === 'DICE_ROLLED')
      dice = (e.payload as { readonly dice: readonly [number, number] }).dice;
    const say = journalSay(
      e,
      announcement(e, {
        me: c.me,
        t: c.t,
        locale: c.locale,
        cellName: c.cellName,
        dice,
        stepSec: null,
        ...(c.name === undefined ? {} : { name: c.name }),
      }),
      c.t,
    );
    // A bid is said at most once per 2 s live; here each would be a line, so the history keeps none of them.
    if (say !== null && say.journal !== null && say.bid !== true)
      lines.push({ text: say.journal ?? say.text, seat: announcementSeat(e) ?? null });
    const line = journalLine(e, c);
    if (line !== null)
      lines.push({ text: line, seat: journalSeat(e), round: e.type === 'ROUND_STARTED' });
  }
  return lines
    .slice(-max)
    .map((l, i) => ({ id: i + 1, ...l }))
    .reverse();
}
