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

/** One action's events, by its seq, as `history` sends them. */
export interface HistoryBatch {
  readonly seq: number;
  readonly events: readonly WireEvent[];
}

/**
 * Scenario audit r2 group 3 M-1: the batches of a `history` that go under the journal's lines, as older ones: those
 * up to the first state this screen got (`firstState`, never played here), when live events were played already
 * (`played`; the batches after it go on top). A reload whose live events came before the skin takes the whole
 * history here; a screen started from the waiting room only the start, which it never played. Null `firstState`
 * once a history was written.
 */
export function olderBatches(
  batches: readonly HistoryBatch[],
  firstState: number | null,
  played: number | null,
): HistoryBatch[] {
  if (firstState === null || played === null) return [];
  const upTo = Math.min(firstState, played);
  return batches.filter((b) => b.seq <= upTo);
}

/**
 * The journal lines of the batches after seq `after` (all of them for null), newest first as the journal holds
 * them, at most `max`; ids go on from `lastId`.
 */
export function historyJournal(
  batches: readonly HistoryBatch[],
  c: HistoryContext,
  max: number,
  after: number | null = null,
  lastId = 0,
): JournalLine[] {
  const lines: Omit<JournalLine, 'id'>[] = [];
  let dice: readonly [number, number] | null = null;
  const surrendered = new Set<number>();
  const jc: JournalContext = { ...c, surrendered: (seat) => surrendered.has(seat) };
  for (const b of batches)
    for (const e of b.events) {
      if (e.type === 'SURRENDERED') surrendered.add(Number(e.payload?.['seat']));
      if (e.type === 'DICE_ROLLED')
        dice = (e.payload as { readonly dice: readonly [number, number] }).dice;
      // Already in the journal; a roll before `after` still gives its dice to a move after it.
      if (after !== null && b.seq <= after) continue;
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
      const line = journalLine(e, jc);
      if (line !== null)
        lines.push({ text: line, seat: journalSeat(e), round: e.type === 'ROUND_STARTED' });
    }
  return lines
    .slice(-max)
    .map((l, i) => ({ id: lastId + i + 1, ...l }))
    .reverse();
}
