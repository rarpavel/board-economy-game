/**
 * «Випробування» (spec §25 З950): short solo matches against bots that start from a prepared table and end at a goal.
 * The rules are the engine's own; a challenge only fixes the table, the state after the role pick and the goal on top.
 *
 * One definition for three readers: the room lays the table (server), the simulator checks the difficulty (bots) and
 * the client shows the goal. The client loads this module apart from the first load (`@rollisle/protocol/challenges`).
 */
import type { CellIndex, MatchState, ProjectedState, RoleId, SeatId } from '@rollisle/engine';
import type { ChallengeId } from './room.ts';

/** A holding at the start: a cell, its level, or mortgaged. */
export interface ChallengeCell {
  readonly cell: CellIndex;
  readonly level?: 1 | 2 | 3;
  readonly mortgaged?: true;
}

export interface ChallengeSeat {
  readonly role: RoleId;
  readonly cash: number;
  readonly position: CellIndex;
  readonly holdings: readonly ChallengeCell[];
}

/** What to reach. Each is read from the public state alone, so everybody at the table could check it. */
export type ChallengeGoal =
  /** Hold a whole group. */
  | { readonly kind: 'group' }
  /** Have this many levels on own holdings at once. */
  | { readonly kind: 'levels'; readonly levels: number }
  /** No mortgaged holding, no open debt and at least this much cash. */
  | { readonly kind: 'debtFree'; readonly cash: number }
  /** The largest capital once the last round is over. */
  | { readonly kind: 'lead' }
  /** Every rival is out of the match. */
  | { readonly kind: 'lastStanding' };

/** A prepared table with its goal: one of the six below, or the one of a day (`daily.ts`). */
export interface ChallengeTable {
  readonly bots: 'easy' | 'intermediate' | 'medium';
  readonly goal: ChallengeGoal;
  /** The goal must be reached by the end of this round. */
  readonly rounds: number;
  readonly you: ChallengeSeat;
  readonly rivals: readonly ChallengeSeat[];
}

export interface Challenge extends ChallengeTable {
  readonly id: ChallengeId;
  readonly difficulty: 'easy' | 'medium' | 'hard';
}

const h = (cell: CellIndex, level?: 1 | 2 | 3): ChallengeCell =>
  level === undefined ? { cell } : { cell, level };
const m = (cell: CellIndex): ChallengeCell => ({ cell, mortgaged: true });

/** Easy to hard, the order of the list. The numbers come from the simulator (docs/specs/950-challenges.md). */
export const CHALLENGES: readonly Challenge[] = [
  {
    id: 'group',
    difficulty: 'easy',
    bots: 'easy',
    goal: { kind: 'group' },
    rounds: 8,
    you: { role: 'negotiator', cash: 150, position: 0, holdings: [h(25), h(17), h(4)] },
    rivals: [
      { role: 'logist', cash: 500, position: 0, holdings: [h(19), h(26), h(13), h(9)] },
      { role: 'traveler', cash: 500, position: 0, holdings: [h(20), h(27), h(14), h(29)] },
    ],
  },
  {
    id: 'build',
    difficulty: 'easy',
    bots: 'easy',
    goal: { kind: 'levels', levels: 7 },
    rounds: 8,
    you: { role: 'builder', cash: 200, position: 0, holdings: [h(9), h(10), h(11), h(5)] },
    rivals: [
      { role: 'logist', cash: 700, position: 0, holdings: [h(13), h(14), h(25), h(12)] },
      { role: 'traveler', cash: 700, position: 0, holdings: [h(17), h(19), h(29), h(21)] },
    ],
  },
  {
    id: 'debt',
    difficulty: 'medium',
    bots: 'intermediate',
    goal: { kind: 'debtFree', cash: 200 },
    rounds: 9,
    you: {
      role: 'traveler',
      cash: 100,
      position: 0,
      holdings: [m(1), m(9), m(13), m(14), h(17), h(21)],
    },
    rivals: [
      { role: 'builder', cash: 500, position: 0, holdings: [h(29), h(30), h(3), h(5)] },
      { role: 'logist', cash: 500, position: 0, holdings: [h(10), h(11), h(25), h(12)] },
    ],
  },
  {
    id: 'behind',
    difficulty: 'medium',
    bots: 'intermediate',
    goal: { kind: 'lead' },
    rounds: 12,
    you: { role: 'negotiator', cash: 700, position: 0, holdings: [h(13), h(14), h(15), h(17)] },
    rivals: [
      { role: 'traveler', cash: 500, position: 0, holdings: [h(9), h(10), h(25), h(29), h(12)] },
      { role: 'logist', cash: 500, position: 0, holdings: [h(19), h(20), h(26), h(30), h(21)] },
    ],
  },
  {
    id: 'duel',
    difficulty: 'hard',
    bots: 'medium',
    goal: { kind: 'lastStanding' },
    rounds: 15,
    you: {
      role: 'builder',
      cash: 700,
      position: 0,
      holdings: [h(17, 2), h(19, 2), h(20, 2), h(13, 1), h(14, 1), h(15, 1)],
    },
    rivals: [
      { role: 'financier', cash: 300, position: 0, holdings: [h(1), h(3), h(25), h(26), h(12)] },
    ],
  },
  {
    id: 'underdog',
    difficulty: 'hard',
    bots: 'medium',
    goal: { kind: 'lead' },
    rounds: 15,
    you: { role: 'builder', cash: 800, position: 0, holdings: [h(25), h(26), h(27), h(9)] },
    rivals: [
      {
        role: 'logist',
        cash: 600,
        position: 0,
        holdings: [h(17, 1), h(19, 1), h(20, 1), h(11), h(5), h(12)],
      },
      {
        role: 'traveler',
        cash: 800,
        position: 0,
        holdings: [h(13), h(14), h(29), h(30), h(21)],
      },
    ],
  },
];

export function challengeById(id: ChallengeId): Challenge {
  const c = CHALLENGES.find((x) => x.id === id);
  if (c === undefined) throw new Error(`no challenge ${id}`);
  return c;
}

/** The person sits first, so a round is one turn of theirs and one of every rival. */
export const CHALLENGE_YOU = 0 as SeatId;

/**
 * The table of the challenge laid over a match whose roles are picked (nobody has moved yet). Everything it does not
 * name (deck, settings, config) stays as dealt.
 */
export function layChallenge(state: MatchState, c: ChallengeTable): MatchState {
  const seats = [c.you, ...c.rivals];
  if (state.status !== 'playing' || state.globalTurn !== 1 || state.seats.length !== seats.length)
    throw new Error(`challenge ${c.goal.kind}: the match is not at its first turn`);
  const held = new Map(seats.flatMap((s, seat) => s.holdings.map((x) => [x.cell, { seat, x }])));
  return {
    ...state,
    seats: state.seats.map((p, i) => {
      const s = seats[i] as ChallengeSeat;
      return { ...p, role: s.role, cash: s.cash, position: s.position };
    }),
    cells: state.cells.map((cell) => {
      const at = held.get(cell.index);
      if (at === undefined) return { ...cell, owner: null, level: 0, mortgage: null };
      const def = state.config.board[cell.index];
      const price =
        def?.kind === 'property' ? state.config.groups[def.group].price : state.config.infra.price;
      return {
        ...cell,
        owner: at.seat as SeatId,
        level: at.x.level ?? 0,
        mortgage:
          at.x.mortgaged === true
            ? {
                principal: Math.floor((price * state.config.mortgageBp) / 10_000),
                feePaid: false,
              }
            : null,
        builtAtGlobalTurn: at.x.level === undefined ? null : 0,
      };
    }),
  };
}

export type ChallengeStatus = 'open' | 'won' | 'lost';

type Seen = Pick<ProjectedState, 'status' | 'seats' | 'cells' | 'round'> & {
  readonly interrupts: readonly unknown[];
};

/** Holdings of the largest part of one group `you` own, with the group's size: «2 з 3». */
export function bestGroup(
  s: Pick<Seen, 'cells'>,
  board: MatchState['config']['board'],
  you: SeatId = CHALLENGE_YOU,
): { readonly have: number; readonly of: number } {
  const size = new Map<string, { have: number; of: number }>();
  board.forEach((d, i) => {
    if (d.kind !== 'property') return;
    const g = size.get(d.group) ?? { have: 0, of: 0 };
    g.of += 1;
    if (s.cells[i]?.owner === you) g.have += 1;
    size.set(d.group, g);
  });
  return [...size.values()].reduce((a, b) => (b.have / b.of > a.have / a.of ? b : a));
}

export function levelsOf(s: Pick<Seen, 'cells'>, you: SeatId = CHALLENGE_YOU): number {
  return s.cells.reduce((n, x) => n + (x.owner === you ? x.level : 0), 0);
}

export function mortgagedOf(s: Pick<Seen, 'cells'>, you: SeatId = CHALLENGE_YOU): number {
  return s.cells.filter((x) => x.owner === you && x.mortgage !== null).length;
}

/**
 * Where the challenge stands. A goal counts only while nothing is being settled (no auction, debt or liquidation), so
 * cash that is already owed never wins. `capitalOf`: the capital the match's own results use.
 */
export function challengeStatus(
  c: ChallengeTable,
  s: Seen,
  board: MatchState['config']['board'],
  capitalOf: (seat: SeatId) => number,
  you: SeatId = CHALLENGE_YOU,
): ChallengeStatus {
  if (s.status === 'rolePick') return 'open';
  const me = s.seats.find((p) => p.seat === you);
  if (me === undefined || me.status !== 'active') return 'lost';
  const rivals = s.seats.filter((p) => p.seat !== you && p.status === 'active');
  // Nobody left to play against: whatever was asked for, the person has beaten the table.
  if (rivals.length === 0) return 'won';
  const over = s.round > c.rounds || s.status === 'finished';
  if (c.goal.kind === 'lead') {
    if (!over) return 'open';
    const mine = capitalOf(you);
    return rivals.every((p) => capitalOf(p.seat) < mine) ? 'won' : 'lost';
  }
  if (!over && s.interrupts.length === 0 && reached(c.goal, s, board, me.cash, you)) return 'won';
  return over ? 'lost' : 'open';
}

function reached(
  goal: Exclude<ChallengeGoal, { kind: 'lead' }>,
  s: Seen,
  board: MatchState['config']['board'],
  cash: number,
  you: SeatId,
): boolean {
  switch (goal.kind) {
    case 'group': {
      const g = bestGroup(s, board, you);
      return g.have === g.of;
    }
    case 'levels':
      return levelsOf(s, you) >= goal.levels;
    case 'debtFree':
      return cash >= goal.cash && mortgagedOf(s, you) === 0;
    case 'lastStanding':
      return false;
  }
}
