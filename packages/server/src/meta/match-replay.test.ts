/** Spec §25 З790: the replay is the match that was played, seen from the player's own seat, and nothing more. */
import { project, projectEvents, reduce } from '@rollisle/engine';
import type { DomainEvent, MatchState, SeatId, Viewer } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import type { JournalEntry, Match } from '../match.ts';
import { playOut } from '../play-out.test-util.ts';
import { replayable, replayFrames, viewerAt, type ReplayFrame } from './match-replay.ts';

const json = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const storedOf = (m: Match) => ({ seq: m.state.seq, state: json(m.state) });
const seatView = (seat: SeatId): ((seq: number) => Viewer) => viewerAt(seat, null, null);

/** Every state and its events of the match, as the room had them. */
function live(m: Match): Map<number, { state: MatchState; events: readonly DomainEvent[] }> {
  const out = new Map<number, { state: MatchState; events: readonly DomainEvent[] }>();
  let state = null as unknown as MatchState;
  for (const e of m.journal) {
    const r = reduce(state, e.action);
    if (!r.ok) throw new Error(r.error);
    state = r.state;
    out.set(e.seq, { state, events: r.events });
  }
  return out;
}

async function framesOf(m: Match, view: (seq: number) => Viewer): Promise<readonly ReplayFrame[]> {
  const r = await replayFrames(m.journal, storedOf(m), view);
  if (r === null) throw new Error('no replay');
  return r.frames;
}

const types = (f: ReplayFrame): string[] => f.batches.flatMap((b) => b.events.map((e) => e.type));

describe('a match by turns (З790)', () => {
  it.each([31, 5, 77])(
    'seed %i: every seat gets exactly what the live projection gave it',
    async (seed) => {
      const m = playOut(seed);
      const all = live(m);
      for (const { seat } of m.state.seats) {
        const viewer: Viewer = { kind: 'seat', seat };
        const frames = await framesOf(m, seatView(seat));
        for (const f of frames)
          expect(json(f.state)).toEqual(
            json(project(all.get(f.state.seq)?.state as MatchState, viewer)),
          );
        const shown = frames.flatMap((f) => f.batches.flatMap((b) => json(b.events)));
        const was = [...all.values()].flatMap((x) =>
          json(projectEvents(x.events, x.state, viewer)),
        );
        expect(shown).toEqual(was);
      }
    },
  );

  it('one frame a turn, after the start before the first turn, and the end apart', async () => {
    const m = playOut(31);
    const frames = await framesOf(m, seatView(0));
    const starts = [...live(m).values()].flatMap((x) =>
      x.events.filter((e) => e.type === 'TURN_STARTED'),
    );
    const [first, last] = [frames[0], frames.at(-1)];
    expect(first?.state.status).toBe('rolePick');
    expect(last?.state.status).toBe('finished');
    expect(types(last as ReplayFrame)).toContain('MATCH_ENDED');
    const turns = frames.slice(1, -1);
    expect(turns).toHaveLength(starts.length);
    for (const f of turns) {
      expect(types(f).filter((t) => t === 'TURN_STARTED')).toHaveLength(1);
      // The turn's own player still has it at the end of the frame.
      expect(f.state.turn).not.toBeNull();
    }
    // A mini-deck round start belongs to the turn it opens.
    const global = turns.find((f) => types(f).includes('GLOBAL_DRAWN'));
    expect(types(global as ReplayFrame).slice(0, 2)).toEqual(['ROUND_STARTED', 'GLOBAL_DRAWN']);
  });

  it('never holds the deck, the dice to come, or the others’ role offers and trades', async () => {
    const m = playOut(5);
    const r = await replayFrames(m.journal, storedOf(m), seatView(1));
    for (const f of r?.frames ?? []) {
      expect(Object.keys(f.state.deck).sort()).toEqual(['discard', 'drawPile']);
      expect(typeof f.state.deck.drawPile).toBe('number');
      for (const o of Object.values(f.state.trades)) expect([o.from, o.to]).toContain(1);
      expect(Object.keys(f.state.rolePick?.offers ?? {}).filter((k) => k !== '1')).toEqual([]);
    }
    const text = JSON.stringify(r?.frames);
    for (const secret of ['"spare"', '"deckOrder"', '"lastOfferId"', '"clientActionId"'])
      expect(text).not.toContain(secret);
  });

  it('a friend called in, and one who left, see the part without them as a spectator does', async () => {
    const m = playOut(31);
    const all = live(m);
    const [joined, left] = [40, 200];
    const view = viewerAt(2, joined, left);
    expect(view(joined)).toEqual({ kind: 'spectator' });
    expect(view(joined + 1)).toEqual({ kind: 'seat', seat: 2 });
    expect(view(left)).toEqual({ kind: 'seat', seat: 2 });
    expect(view(left + 1)).toEqual({ kind: 'spectator' });
    const frames = await framesOf(m, view);
    expect(frames[0]?.state.rolePick).toEqual({ offers: {}, picks: {} });
    const outside = (seq: number): boolean => seq <= joined || seq > left;
    const shown = frames.flatMap((f) => f.batches).filter((b) => outside(b.seq));
    const was = [...all].flatMap(([seq, x]) => {
      const events = projectEvents(x.events, x.state, { kind: 'spectator' });
      return outside(seq) && events.length > 0 ? [{ seq, events: json(events) }] : [];
    });
    expect(json(shown)).toEqual(was);
  });

  it('no replay when the rules give another match: another end, a rejected action, a cut journal', async () => {
    const m = playOut(31);
    const stored = storedOf(m);
    const other = json(stored.state) as unknown as { round: number };
    other.round += 1;
    expect(await replayFrames(m.journal, { ...stored, state: other }, seatView(0))).toBeNull();
    const j = m.journal;
    const twice = [...j.slice(0, 30), j[29], ...j.slice(30)] as JournalEntry[];
    expect(await replayFrames(twice, stored, seatView(0))).toBeNull();
    expect(await replayFrames(j.slice(0, -1), stored, seatView(0))).toBeNull();
    expect(await replayFrames([], stored, seatView(0))).toBeNull();
  });
});

describe('whether a match can be asked for', () => {
  const now = new Date('2026-12-28T12:00:00Z');
  const at = (days: number): Date => new Date(now.getTime() - days * 86_400_000);
  const m = { status: 'finished', finishedAt: at(1), engineVersion: '0', stored: true };
  it('30 days, whatever rows are left; then the version of the rules', () => {
    expect(replayable(m, now)).toBe('rules');
    expect(replayable({ ...m, finishedAt: at(30) }, now)).toBe('gone');
    expect(replayable({ ...m, finishedAt: null }, now)).toBe('gone');
    expect(replayable({ ...m, stored: false }, now)).toBe('gone');
    expect(replayable({ ...m, status: 'abandoned' }, now)).toBe('gone');
  });
});
