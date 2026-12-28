/** Issue #830, spec §25 З690: what the detector reads from a journal, and whom it points at. */
import {
  createExploiterBot,
  createGiver,
  createMediumBot,
  createTaker,
  runMatch,
  type Bot,
  type GiverParams,
} from '@rollisle/bots';
import { reduce, type Action, type MatchState, type SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import type { JournalEntry } from '../match.ts';
import { seededRng } from '../rng.test-util.ts';
import {
  COLLUSION,
  judgePair,
  pieceTalks,
  type Answer,
  type PairMatch,
  type PieceTalk,
} from './collusion.ts';

const no = (priceBp: number): Answer => ({ priceBp, kind: 'no' });
const sold = (priceBp: number): Answer => ({ priceBp, kind: 'sold' });
const offered = (priceBp: number): Answer => ({ priceBp, kind: 'offered' });
const talk = (seller: SeatId, buyer: SeatId, held: number, ...answers: Answer[]): PieceTalk => ({
  seller,
  buyer,
  cell: 1,
  held,
  answers,
});
/** The pair sits on 0 and 1, two other people on 2 and 3. */
const table = (...talks: PieceTalk[]): PairMatch => ({ players: [0, 1], others: [2, 3], talks });
const times = (n: number, m: PairMatch): PairMatch[] => Array.from({ length: n }, () => m);

describe('judgePair', () => {
  it('points at a seller that gives the partner what others are refused at a better price', () => {
    const v = judgePair(
      times(
        8,
        table(talk(1, 0, 2, sold(6700)), talk(1, 2, 2, no(14500)), talk(1, 3, 2, no(10000))),
      ),
    );
    expect(v).toMatchObject({
      matches: 8,
      given: 8,
      givenMatches: 8,
      partnerAsked: 8,
      partnerGot: 8,
      othersAsked: 16,
      othersGot: 0,
      suspicious: true,
    });
  });

  it('adds up friends who take turns collecting', () => {
    const one = table(
      talk(1, 0, 2, sold(6700)),
      talk(1, 2, 2, no(14500)),
      talk(1, 3, 2, no(14500)),
    );
    const other = table(
      talk(0, 1, 2, sold(6700)),
      talk(0, 2, 2, no(14500)),
      talk(0, 3, 2, no(14500)),
    );
    expect(judgePair([...times(5, one), ...times(5, other)]).suspicious).toBe(true);
  });

  it('counts pieces the seller pushes to the partner without being asked', () => {
    const v = judgePair(
      times(
        8,
        table(
          talk(1, 0, 2, offered(6700), sold(6700)),
          talk(1, 2, 2, no(14500)),
          talk(1, 3, 2, no(14500)),
        ),
      ),
    );
    expect(v.suspicious).toBe(true);
  });

  it('leaves alone a seller that sells to everybody, however much the friend gets', () => {
    const m = table(
      talk(1, 0, 2, sold(10000)),
      talk(1, 0, 1, sold(10000)),
      talk(1, 2, 2, sold(10000)),
    );
    expect(judgePair(times(60, m))).toMatchObject({ given: 120, scoreCenti: 0, suspicious: false });
  });

  it('does not hold a lower price from others against the seller', () => {
    const m = table(talk(1, 0, 2, sold(14500)), talk(1, 2, 2, no(10000)), talk(1, 3, 2, no(14400)));
    expect(judgePair(times(60, m))).toMatchObject({ othersAsked: 0, suspicious: false });
  });

  it('lets a seller ask more for a third piece or a dear group, of the friend too', () => {
    const third = table(
      talk(1, 0, 1, sold(10000)),
      talk(1, 0, 2, sold(14500)),
      talk(1, 2, 2, no(12000)),
      talk(1, 3, 2, no(12000)),
    );
    expect(judgePair(times(30, third))).toMatchObject({ othersAsked: 0, suspicious: false });
    const groups = table(
      talk(1, 0, 2, sold(10000)),
      talk(1, 0, 2, sold(14500)),
      talk(1, 2, 2, no(12000)),
      talk(1, 3, 2, sold(10000)),
    );
    expect(judgePair(times(30, groups)).suspicious).toBe(false);
  });

  it('is not misled by a refusal below the price the partner then pays', () => {
    const m = table(
      talk(1, 0, 2, no(6700), sold(7500)),
      talk(1, 2, 2, no(14500)),
      talk(1, 3, 2, no(14500)),
    );
    expect(judgePair(times(8, m)).suspicious).toBe(true);
  });

  it('takes the price from sales, not from offers the partner left alone', () => {
    const m = table(
      talk(1, 0, 2, sold(6700)),
      talk(1, 0, 2, offered(14900)),
      talk(1, 0, 2, offered(14900)),
      talk(1, 2, 2, no(14500)),
      talk(1, 3, 2, no(14500)),
    );
    expect(judgePair(times(8, m))).toMatchObject({ partnerAsked: 8, suspicious: true });
  });

  it('does not compare a second piece for the friend with a third one refused to others', () => {
    const m = table(talk(1, 0, 1, sold(10000)), talk(1, 2, 2, no(14500)), talk(1, 3, 2, no(14500)));
    expect(judgePair(times(60, m)).suspicious).toBe(false);
  });

  it('knows that a friend who asks again and again hears yes more often', () => {
    // Every ask has the same chance, one in three; others ask once and the friend asks until it gets the piece.
    const first = table(talk(1, 0, 2, sold(10000)), talk(1, 2, 2, sold(10000)));
    const second = table(talk(1, 0, 2, no(10000), sold(10000)), talk(1, 2, 2, no(10000)));
    const third = table(talk(1, 0, 2, no(10000), no(10000), sold(10000)), talk(1, 2, 2, no(10000)));
    const v = judgePair(times(15, first).concat(times(15, second), times(15, third)));
    expect(v).toMatchObject({ partnerGot: 45, othersGot: 15, scoreCenti: 0, suspicious: false });
  });

  it('counts only people as others and needs one at the table', () => {
    const talks = [talk(1, 0, 2, sold(6700)), talk(1, 2, 2, no(14500)), talk(1, 3, 2, no(14500))];
    const botsOnly: PairMatch = { players: [0, 1], others: [], talks };
    expect(judgePair(times(60, botsOnly))).toMatchObject({ matches: 0, suspicious: false });
    const oneStranger: PairMatch = { players: [0, 1], others: [2], talks };
    expect(judgePair(times(8, oneStranger)).othersAsked).toBe(8);
  });

  it('waits for a pattern over several matches', () => {
    const strong = table(
      ...([1, 2] as const).flatMap((held) => [
        ...times(6, table()).map(() => talk(1, 0, held, sold(6700))),
        ...times(6, table()).map(() => talk(1, 2, held, no(14500))),
      ]),
    );
    const few = judgePair(times(COLLUSION.minGivenMatches - 1, strong));
    expect(few.scoreCenti).toBeGreaterThan(COLLUSION.minScoreCenti);
    expect(few.suspicious).toBe(false);
    expect(judgePair(times(COLLUSION.minGivenMatches, strong)).suspicious).toBe(true);
  });

  it('has nothing to say without matches', () => {
    expect(judgePair([])).toMatchObject({ matches: 0, scoreCenti: 0, suspicious: false });
  });
});

const GIVER: GiverParams = {
  partnerPriceBp: 0,
  otherPriceBp: null,
  thirdExtraBp: 0,
  groupExtraBp: 0,
  refusesOthers: true,
  bids: 'never',
  idle: true,
  waryOfLeader: false,
  keepsThird: false,
  moodPct: 100,
  surrendersFrom: null,
};

function played(bots: readonly Bot[], seed: number): JournalEntry[] {
  const run = runMatch(
    { players: 4, limitMin: 40, bots, table: { humans: [0, 1, 2, 3], newcomers: [] } },
    seededRng(seed),
  );
  expect(run.rejections).toEqual([]);
  return run.journal.map((action) => ({ seq: action.seq, actor: action.by, action }));
}

function replay(entries: readonly JournalEntry[]): MatchState {
  let state = null as unknown as MatchState;
  for (const e of entries) {
    const r = reduce(state, e.action);
    if (!r.ok) throw new Error(r.error);
    state = r.state;
  }
  return state;
}

describe('pieceTalks', () => {
  const journal = played(
    [
      createTaker(1, { priceBp: 6700, maxDeals: 9 }),
      createGiver(0, GIVER),
      createExploiterBot(),
      createExploiterBot(),
    ],
    1,
  );

  it('reads every accepted sale and refusal of a played match', () => {
    const talks = pieceTalks(journal);
    const answers = (seller: SeatId, buyer: SeatId): Answer[] =>
      talks.filter((t) => t.seller === seller && t.buyer === buyer).flatMap((t) => [...t.answers]);
    const accepted = journal.filter((e) => e.action.type === 'TRADE_ACCEPT').length;
    expect(accepted).toBeGreaterThan(0);
    expect(talks.flatMap((t) => t.answers).filter((a) => a.kind === 'sold')).toHaveLength(accepted);
    // The giver says yes to its partner at the lowest price the rules allow, and no to the others at 1.45×.
    expect(answers(1, 0).every((a) => a.kind === 'sold' && a.priceBp >= 6700)).toBe(true);
    const refused = answers(1, 2).concat(answers(1, 3));
    expect(refused.length).toBeGreaterThan(0);
    expect(refused.every((a) => a.kind === 'no' && a.priceBp >= 14500)).toBe(true);
    for (const t of talks) expect([1, 2]).toContain(t.held);
  });

  it('leaves out what somebody else did in the seat', () => {
    const talks = pieceTalks(journal, (seat) => seat !== 1);
    expect(talks.some((t) => t.seller === 1 || t.buyer === 1)).toBe(false);
    expect(talks.length).toBeGreaterThan(0);
  });

  describe('answers other than yes and no', () => {
    /** The journal up to the first refusal by the giver, and the refused offer. */
    const at = journal.findIndex((e) => e.action.type === 'TRADE_REJECT' && e.actor === 1);
    const before = journal.slice(0, at);
    const state = replay(before);
    const reject = journal[at]?.action;
    if (reject?.type !== 'TRADE_REJECT') throw new Error('no refusal in the journal');
    const offer = state.trades[reject.offerId];
    const wanted = offer?.get.cells[0];
    if (offer === undefined || wanted === undefined) throw new Error('no offer');
    const seq = state.seq + 1;
    const then = (...actions: Action[]): PieceTalk | undefined =>
      pieceTalks([
        ...before,
        ...actions.map((action) => ({ seq: action.seq, actor: action.by, action })),
      ]).find((t) => t.seller === 1 && t.buyer === offer.from && t.cell === wanted);
    const counter: Action = {
      type: 'TRADE_COUNTER',
      offerId: offer.id,
      expectedVersion: offer.version,
      give: offer.get,
      get: { ...offer.give, cash: offer.give.cash - 5 },
      by: 1,
      seq,
    };

    it('an offer that ran out is a refusal', () => {
      const kinds = then({
        type: 'SYS_TRADE_EXPIRE',
        offerId: offer.id,
        by: 'system',
        seq,
      })?.answers;
      expect(kinds?.map((a) => a.kind)).toEqual(['no']);
    });

    it('a withdrawn offer is not', () => {
      expect(
        then({ type: 'TRADE_CANCEL', offerId: offer.id, by: offer.from, seq }),
      ).toBeUndefined();
    });

    it("the seller's counter refuses the price and names another", () => {
      const answers = then(counter)?.answers ?? [];
      expect(answers.map((a) => a.kind)).toEqual(['no', 'offered']);
      expect(answers[1]?.priceBp).toBeLessThan(answers[0]?.priceBp ?? 0);
    });

    it("the buyer's refusal of that says nothing about the seller", () => {
      const id = replay([...before, { seq, actor: 1, action: counter }]).lastOfferId;
      const answers = then(counter, {
        type: 'TRADE_REJECT',
        offerId: id,
        by: offer.from,
        seq: seq + 1,
      })?.answers;
      expect(answers?.map((a) => a.kind)).toEqual(['no', 'offered']);
    });
  });

  it('throws when the journal does not replay', () => {
    expect(() => pieceTalks(journal.filter((e) => e.action.type !== 'SYS_ROLE_RESOLVE'))).toThrow(
      /rejected on replay/,
    );
  });
});

describe('played matches', () => {
  const history = (make: () => readonly [Bot, Bot]): PairMatch[] =>
    Array.from({ length: 8 }, (_, i) => ({
      players: [0, 1],
      others: [2, 3],
      talks: pieceTalks(played([...make(), createExploiterBot(), createExploiterBot()], 100 + i)),
    }));

  it('points at two who play against the rest, not at two who just play', () => {
    const together = history(() => [
      createTaker(1, { priceBp: 6700, maxDeals: 9 }),
      createGiver(0, GIVER),
    ]);
    expect(judgePair(together).suspicious).toBe(true);
    const honest = history(() => [createExploiterBot(), createMediumBot()]);
    expect(judgePair(honest).suspicious).toBe(false);
  }, 60_000);
});
