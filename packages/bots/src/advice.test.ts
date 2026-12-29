/** Spec §25 З970: advice only on the player's own habits, only where it was measured to matter, and true to the match. */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  ADVICE_MAX,
  ADVICE_MIN,
  findAdvice,
  follow,
  FRAMES_PER_STEP,
  type Advice,
} from './advice.ts';
import { playAdvised, PERSONS, worthOf, type AdvisedMatch, type Person } from './sim/advice.ts';

const matches: AdvisedMatch[] = [];
beforeAll(async () => {
  const persons = Object.keys(PERSONS) as Person[];
  for (let seed = 1; seed <= 36; seed++)
    matches.push(await playAdvised(seed, persons[seed % persons.length]));
}, 60_000);

type Of<K extends Advice['kind']> = Extract<Advice, { kind: K }>;
/** Every advice of the kind with its match; the matches above give some of each. */
function all<K extends Advice['kind']>(kind: K): { m: AdvisedMatch; a: Of<K> }[] {
  const out = matches.flatMap((m) =>
    m.advice.flatMap((a) => (a.kind === kind ? [{ m, a: a as Of<K> }] : [])),
  );
  expect(out.length).toBeGreaterThan(0);
  return out;
}

/** Of the player's first `turns` turns from `frame` on, those (by turn id) in which they asked nobody for a trade. */
function quietTurns(m: AdvisedMatch, frame: number, turns: number): number {
  const asked = new Map<number, boolean>();
  for (const [i, f] of m.input.frames.entries()) {
    let view = m.input.frames[i - 1]?.state;
    if (i < frame || view === undefined) continue;
    for (const e of f.batches.flatMap((b) => b.events)) {
      const { turn } = view;
      if (turn?.seat === m.you) {
        const asks = /^TRADE_(OFFERED|COUNTERED)$/.test(e.type) && e.payload?.['from'] === m.you;
        asked.set(turn.turnId, (asked.get(turn.turnId) ?? false) || asks);
      }
      view = follow(view, e, m.input.config);
    }
  }
  const first = m.input.frames[frame]?.state.turn?.turnId ?? 0;
  return [...asked]
    .filter(([id]) => id >= first)
    .slice(0, turns)
    .filter(([, asks]) => !asks).length;
}

describe('findAdvice', () => {
  it('follows cash, places, owners, levels and pledges through a turn exactly', () => {
    let compared = 0;
    for (const { input } of matches)
      for (const [i, f] of input.frames.entries()) {
        const before = input.frames[i - 1];
        const events = f.batches.flatMap((b) => b.events);
        // What a trade moved is not in its event, and the advice leaves the rest of such a turn alone.
        if (before === undefined || events.some((e) => e.type === 'TRADE_ACCEPTED')) continue;
        const got = events.reduce((v, e) => follow(v, e, input.config), before.state);
        const facts = (s: typeof got): unknown => ({
          round: s.round,
          seats: s.seats.map((x) => [x.cash, x.position, x.status, x.jail !== null]),
          cells: s.cells.map((c) => [c.owner, c.level, c.mortgage !== null]),
        });
        if (f.state.status !== 'playing') continue;
        expect(facts(got)).toEqual(facts(f.state));
        compared++;
      }
    expect(compared).toBeGreaterThan(500);
  });

  it('gives at most four, in the order of the match, never past the measured limits', () => {
    for (const { advice, input } of matches) {
      expect(advice.length).toBeLessThanOrEqual(ADVICE_MAX);
      expect(advice.map((a) => a.frame)).toEqual(advice.map((a) => a.frame).sort((x, y) => x - y));
      for (const a of advice) {
        if (a.kind === 'build') expect(a.turns).toBeGreaterThanOrEqual(ADVICE_MIN.buildTurns);
        if (a.kind === 'offer') expect(a.turns).toBeGreaterThanOrEqual(ADVICE_MIN.offerTurns);
        if (a.kind === 'lots') {
          expect(a.lots.length).toBeGreaterThanOrEqual(ADVICE_MIN.lots);
          const saved = a.lots.reduce((sum, l) => sum + l.nominal - l.price, 0);
          expect(saved).toBeGreaterThanOrEqual(ADVICE_MIN.lotsSaved);
        }
        expect(input.frames[a.frame]?.state.round).toBe(a.round);
        expect(input.frames[a.frame]?.state.lastRound).toBe(false);
      }
    }
  });

  it('«build»: the whole group is the player’s, the cash is there, and nothing is built', () => {
    for (const { m, a } of all('build')) {
      const s = m.input.frames[a.frame]?.state;
      const group = m.input.config.board.flatMap((d, i) =>
        d.kind === 'property' && d.group === a.group ? [i] : [],
      );
      expect(group.map((i) => s?.cells[i]?.owner)).toEqual(group.map(() => m.you));
      expect(s?.seats[m.you]?.cash).toBe(a.cash);
      expect(a.rentNext).toBeGreaterThan(a.rent);
      const turns = m.input.frames
        .slice(a.frame)
        .filter((f) => f.state.turn?.seat === m.you)
        .slice(0, a.turns);
      const built = turns
        .flatMap((f) => f.batches.flatMap((b) => b.events))
        .filter((e) => e.type === 'UPGRADE_BUILT' && e.payload?.['seat'] === m.you);
      expect(built).toEqual([]);
    }
  });

  it('«offer»: only the last piece is missing, a rival has it, the player asked nobody', () => {
    for (const { m, a } of all('offer')) {
      const s = m.input.frames[a.frame]?.state;
      const owners = m.input.config.board.flatMap((d, i) =>
        d.kind === 'property' && d.group === a.group ? [s?.cells[i]?.owner] : [],
      );
      expect(owners.filter((o) => o !== m.you)).toEqual([a.owner]);
      expect(a.owner).not.toBe(m.you);
      expect(a.price).toBeGreaterThan(0);
      expect(quietTurns(m, a.frame, a.turns)).toBe(a.turns);
    }
  });

  it('«lots»: each went to a rival below its price', () => {
    for (const { m, a } of all('lots')) {
      const closed = m.input.frames
        .flatMap((f) => f.batches.flatMap((b) => b.events))
        .filter((e) => e.type === 'AUCTION_CLOSED');
      for (const l of a.lots) {
        expect(l.price).toBeLessThan(l.nominal);
        const sale = closed.find(
          (e) => e.payload?.['cell'] === l.cell && e.payload['amount'] === l.price,
        );
        expect(sale?.payload?.['winner']).not.toBe(m.you);
        expect(sale?.payload?.['winner']).not.toBeNull();
      }
    }
  });

  it('holds nothing against the player that the room or a stand-in did', async () => {
    for (const { input } of matches) expect(await findAdvice({ ...input, own: [] })).toEqual([]);
  });

  it('is the same every time, and lets the screen draw in between', async () => {
    const m = matches.find((x) => x.advice.length > 0);
    if (m === undefined) throw new Error('no advice');
    let pauses = 0;
    const again = await findAdvice(m.input, () => {
      pauses++;
      return Promise.resolve();
    });
    expect(again).toEqual(m.advice);
    expect(pauses).toBe(Math.floor((m.input.frames.length - 1) / FRAMES_PER_STEP));
  });

  it('can be measured: the rest of the match played with it and without it', () => {
    const { m, a } = all('build')[0] ?? { m: undefined, a: undefined };
    if (m === undefined) throw new Error('no advice');
    const w = worthOf(m, a, 3, 1);
    expect(worthOf(m, a, 3, 1)).toEqual(w);
    expect(Math.abs(w.win)).toBeLessThanOrEqual(1);
    expect(Math.abs(w.share)).toBeLessThanOrEqual(1);
  });
});
