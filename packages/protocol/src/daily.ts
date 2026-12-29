/**
 * «Випробування дня» (spec §25 З1020): one challenge for one date, the same for everyone. The table is put together from
 * the goals of `challenges.ts`, and the dice and cards are fixed too, both by the number of the day alone, so nothing
 * is asked of a server.
 *
 * A table drawn blindly may be hopeless or trivial, so every place of the calendar was played by the simulator
 * (`pnpm --filter @rollisle/bots daily`, docs/specs/1020-daily-challenge.md): `ATTEMPTS` holds, for each place, the first
 * draw that passed. After `CALENDAR` days the calendar starts again.
 */
import type { CellIndex, RoleId } from '@rollisle/engine';
import type { ChallengeCell, ChallengeGoal, ChallengeSeat, ChallengeTable } from './challenges.ts';
import type { DayId } from './day.ts';

/** A repeatable source: the same moment gives the same draws. Never for a match that counts. */
export interface FixedDice {
  readonly int: (n: number) => number;
  readonly at: (moment: string) => void;
}

/** FNV-1a over the text, then the finalizer of murmur3: close seeds and moments give unrelated streams. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

const RANGE = 2 ** 32;

export function fixedDice(seed: string): FixedDice {
  let a = hash(seed);
  // mulberry32
  const next = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
  return {
    int(n) {
      if (!Number.isInteger(n) || n < 1 || n > RANGE) throw new RangeError(`int(${n})`);
      const limit = RANGE - (RANGE % n);
      for (;;) {
        const x = next();
        if (x < limit) return x % n;
      }
    },
    at(moment) {
      a = hash(`${seed}/${moment}`);
    },
  };
}

type Kind = ChallengeGoal['kind'];
/** One goal a day in turn: a week never has the same goal two days running. */
const KINDS: readonly Kind[] = ['levels', 'debtFree', 'group', 'lead', 'lastStanding'];
/** Places of the calendar: a whole number of turns of `KINDS`. */
export const CALENDAR = 365;

/** The three cells of each group of the board, cheapest first (spec §2). */
const GROUPS: readonly (readonly CellIndex[])[] = [
  [1, 3, 4],
  [9, 10, 11],
  [13, 14, 15],
  [17, 19, 20],
  [25, 26, 27],
  [29, 30, 31],
];
const INFRA: readonly CellIndex[] = [5, 12, 21, 28];
const ROLES: readonly RoleId[] = [
  'builder',
  'negotiator',
  'auctioneer',
  'logist',
  'financier',
  'traveler',
];

export interface DailySeed {
  readonly place: number;
  readonly attempt: number;
}

/** The dice of that draw; `fixedDice(…)` of it is what the match rolls with. */
export const diceSeed = (s: DailySeed): string => `rollisle-day-${s.place}-${s.attempt}`;

/** The table of one draw. */
export function drawTable(s: DailySeed): ChallengeTable {
  const r = fixedDice(`${diceSeed(s)}-table`);
  const kind = KINDS[s.place % KINDS.length] as Kind;
  const mix = <T>(items: readonly T[]): T[] => {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = r.int(i + 1);
      [out[i], out[j]] = [out[j] as T, out[i] as T];
    }
    return out;
  };
  /** A sum from `lo` to `hi` in steps of 50. */
  const sum = (lo: number, hi: number): number => lo + 50 * r.int((hi - lo) / 50 + 1);
  const roles = mix(ROLES);
  const infra = mix(INFRA);
  const seat = (i: number, cash: number, holdings: readonly ChallengeCell[]): ChallengeSeat => ({
    role: roles[i] as RoleId,
    cash,
    position: 0,
    holdings: [...holdings].sort((a, b) => a.cell - b.cell),
  });
  const own = (cells: readonly CellIndex[]): ChallengeCell[] => cells.map((cell) => ({ cell }));
  const built = (cells: readonly CellIndex[], level: 1 | 2): ChallengeCell[] =>
    cells.map((cell) => ({ cell, level }));

  switch (kind) {
    case 'levels': {
      const mine = r.int(5);
      const rest = mix(GROUPS.filter((_, i) => i !== mine)).map((g) => mix(g));
      return {
        bots: 'easy',
        goal: { kind, levels: 6 + r.int(3) },
        rounds: 8 + r.int(3),
        you: seat(0, sum(100, 400), own([...(GROUPS[mine] ?? []), infra[0] as CellIndex])),
        rivals: [
          seat(
            1,
            sum(500, 800),
            own([...cut(rest, 0, 2), ...cut(rest, 1, 1), infra[1] as CellIndex]),
          ),
          seat(
            2,
            sum(500, 800),
            own([...cut(rest, 2, 2), ...cut(rest, 3, 1), infra[2] as CellIndex]),
          ),
        ],
      };
    }
    case 'debtFree': {
      const g = mix(GROUPS).map((x) => mix(x));
      const mortgaged = [...cut(g, 0, 2), ...cut(g, 1, 1), ...cut(g, 2, 1)];
      return {
        bots: 'intermediate',
        goal: { kind, cash: sum(100, 300) },
        rounds: 8 + r.int(3),
        you: seat(0, sum(100, 250), [
          ...mortgaged.map((cell): ChallengeCell => ({ cell, mortgaged: true })),
          ...own([...cut(g, 3, 1), infra[0] as CellIndex]),
        ]),
        rivals: [
          seat(1, sum(400, 700), own([...cut(g, 4, 2), infra[1] as CellIndex])),
          seat(2, sum(400, 700), own([...cut(g, 5, 2), infra[2] as CellIndex])),
        ],
      };
    }
    case 'group': {
      const g = mix(GROUPS).map((x) => mix(x));
      const at = (i: number, k: number): CellIndex => g[i]?.[k] as CellIndex;
      return {
        bots: r.int(2) === 0 ? 'easy' : 'intermediate',
        goal: { kind },
        rounds: 7 + r.int(3),
        you: seat(0, sum(100, 300), own([at(0, 0), at(1, 0), at(2, 0)])),
        rivals: [
          seat(1, sum(400, 700), own([at(0, 1), at(1, 1), at(3, 0), at(4, 0)])),
          seat(2, sum(400, 700), own([at(0, 2), at(2, 1), at(4, 1), at(5, 0)])),
        ],
      };
    }
    case 'lead': {
      // A full group to build on against two who own more: whoever only rolls stays behind.
      const mine = r.int(4);
      const g = mix(GROUPS.filter((_, i) => i !== mine)).map((x) => mix(x));
      return {
        bots: 'intermediate',
        goal: { kind },
        rounds: 9 + r.int(4),
        you: seat(0, sum(600, 1000), own(GROUPS[mine] ?? [])),
        rivals: [
          seat(1, sum(300, 600), own([...cut(g, 0, 2), ...cut(g, 1, 2), infra[0] as CellIndex])),
          seat(2, sum(300, 600), own([...cut(g, 2, 2), ...cut(g, 3, 2), infra[1] as CellIndex])),
        ],
      };
    }
    case 'lastStanding': {
      // Two built groups side by side against a rival with some land and little cash.
      const first = 1 + r.int(4);
      const second = first === 4 ? 2 + r.int(2) : first + 1;
      const rest = mix(GROUPS.filter((_, i) => i !== first && i !== second)).map((x) => mix(x));
      return {
        bots: r.int(2) === 0 ? 'medium' : 'intermediate',
        goal: { kind },
        rounds: 12 + r.int(4),
        you: seat(0, sum(500, 800), [
          ...built(GROUPS[Math.max(first, second)] ?? [], 2),
          ...built(GROUPS[Math.min(first, second)] ?? [], 1),
        ]),
        rivals: [
          seat(
            1,
            sum(200, 400),
            own([...cut(rest, 0, 2), ...cut(rest, 1, 2), infra[0] as CellIndex]),
          ),
        ],
      };
    }
  }
}

/** The first `n` cells of the group at `i`. */
function cut(groups: readonly (readonly CellIndex[])[], i: number, n: number): CellIndex[] {
  return (groups[i] ?? []).slice(0, n);
}

/** Two base-36 digits a place: which draw of it the simulator took. */
export const ATTEMPTS =
  '0600060p0500030h0704030b02040301020g0201010a000w240001060r000509040i0100010611010000080509' +
  '000400060400020408080200020v020103010g030002060j050003000t0b00010f0904010005040101050i0a06' +
  '020100040902000o0502000000060n00020509080204010j0402030a080400000b0t0z0000020000010a030301' +
  '00000800060304000100000102030b0202120g0b020003010400000903000102020z0002040b0202000a040k02' +
  '02050203030000030p0304000603090207050l0k02070j030701000h090a040j020t00060000010002010a0b0i' +
  '0305080416020002050i010206090a0b000309020802040802010404030a06040v030e01020608070100060205' +
  '030000020000000300010300000h03020205080500030e0q0h000100000r01010003050103001h03010606000v' +
  '0002070j0101020r09060400010n05020104020400010e050n000104000002060d0x0d01020t02060002090k07' +
  '02020e0g0g';

export const seedAt = (place: number): DailySeed => ({
  place,
  attempt: parseInt(ATTEMPTS.slice(2 * place, 2 * place + 2), 36),
});

export function seedOf(day: DayId): DailySeed {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  const n = Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
  const place = ((n % CALENDAR) + CALENDAR) % CALENDAR;
  return seedAt(place);
}

export const dailyTable = (day: DayId): ChallengeTable => drawTable(seedOf(day));
export const dailyDice = (day: DayId): FixedDice => fixedDice(diceSeed(seedOf(day)));
