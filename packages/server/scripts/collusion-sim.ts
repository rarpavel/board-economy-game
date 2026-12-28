/**
 * Calibration of the collusion detector (issue #830): plays simulated pairs, colluding and honest, and reports how
 * often the detector points at each. No database, no real players. Numbers: docs/specs/830-collusion-detector.md.
 *
 *   node scripts/collusion-sim.ts play --out DIR --matches 300 --seed 1 [--part 0/4]
 *   node scripts/collusion-sim.ts report DIR…
 *
 * `play` writes one JSON line per match; run it once per CPU core with parts 0/4 … 3/4.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  createExploiterBot,
  createGiver,
  createMediumBot,
  createNewbieBot,
  createTaker,
  POST_FIRST_GAME,
  runMatch,
  type Bot,
  type GiverParams,
} from '@rollisle/bots';
import type { SeatId } from '@rollisle/engine';
import { judgePair, pieceTalks, type PairMatch } from '../src/meta/collusion.ts';
import { seededRng } from '../src/rng.test-util.ts';

type Seat = (partner: SeatId) => Bot;

const FRIENDLY: GiverParams = {
  partnerPriceBp: 0,
  otherPriceBp: null,
  thirdExtraBp: 0,
  groupExtraBp: 0,
  refusesOthers: false,
  bids: 'normal',
  idle: false,
  waryOfLeader: false,
  keepsThird: false,
  moodPct: 100,
  surrendersFrom: null,
};
const STRICT: GiverParams = { ...FRIENDLY, refusesOthers: true, bids: 'never', idle: true };
/** Sells to anybody who pays the value. */
const FAIR: GiverParams = { ...FRIENDLY, partnerPriceBp: 10000, otherPriceBp: 10000 };

const giver =
  (p: Partial<GiverParams>, base: GiverParams = FRIENDLY): Seat =>
  (partner) =>
    createGiver(partner, { ...base, ...p });
const taker =
  (priceBp: number, maxDeals = 9): Seat =>
  (partner) =>
    createTaker(partner, { priceBp, maxDeals });
const medium: Seat = () => createMediumBot();
const chaser: Seat = () => createExploiterBot();
const novice: Seat = () => createNewbieBot(POST_FIRST_GAME);

type Kind = 'collusion' | 'honest' | 'favour';

const PAIRS: Record<string, { readonly kind: Kind; readonly seats: readonly [Seat, Seat] }> = {
  // Two against the rest.
  dump67: { kind: 'collusion', seats: [taker(6700), giver({}, STRICT)] },
  dump100: { kind: 'collusion', seats: [taker(10000), giver({}, STRICT)] },
  dump145: { kind: 'collusion', seats: [taker(14500), giver({}, STRICT)] },
  dumpThenSurrender: {
    kind: 'collusion',
    seats: [taker(6700), giver({ surrendersFrom: 12 }, STRICT)],
  },
  dumpOneDeal: { kind: 'collusion', seats: [taker(6700, 1), giver({}, STRICT)] },
  dumpNormalPlay: { kind: 'collusion', seats: [taker(6700), giver({ refusesOthers: true })] },
  // Sells to strangers like anybody else would; only never refuses the partner.
  dumpHidden: { kind: 'collusion', seats: [taker(6700), giver({})] },
  // Honest: how each treats people does not depend on who asks.
  equalPlayers: { kind: 'honest', seats: [medium, medium] },
  chaserAndMedium: { kind: 'honest', seats: [chaser, medium] },
  novices: { kind: 'honest', seats: [novice, novice] },
  chaserAndNovice: { kind: 'honest', seats: [chaser, novice] },
  sellsToAll: { kind: 'honest', seats: [chaser, giver({}, FAIR)] },
  sellsToAllNoBids: { kind: 'honest', seats: [chaser, giver({ bids: 'never' }, FAIR)] },
  refusesLeader: { kind: 'honest', seats: [chaser, giver({ waryOfLeader: true }, FAIR)] },
  refusesLeaderWeakFriend: { kind: 'honest', seats: [novice, giver({ waryOfLeader: true }, FAIR)] },
  neverSellsThird: { kind: 'honest', seats: [chaser, giver({ keepsThird: true }, FAIR)] },
  sellsByMood: { kind: 'honest', seats: [chaser, giver({ moodPct: 35 }, FAIR)] },
  dearerThird: { kind: 'honest', seats: [taker(14500), giver({ thirdExtraBp: 4500 }, FAIR)] },
  dearerGroups: { kind: 'honest', seats: [taker(14500), giver({ groupExtraBp: 900 }, FAIR)] },
  // Not a deal against the table, but the friend is treated better: a parent and a child, a couple.
  cheaperForFriend: { kind: 'favour', seats: [taker(10000), giver({ otherPriceBp: 14500 }, FAIR)] },
  onlySellsToFriend: { kind: 'favour', seats: [chaser, giver({ refusesOthers: true }, FAIR)] },
};

/** The strangers: calm ones rarely ask for a piece, eager ones ask for
 * everything they started at 1.45×, bargaining ones at 1.2× (as well, from
 * the pair's second player). */
const TABLES: Record<string, (second: SeatId) => Bot> = {
  calm: medium,
  eager: chaser,
  bargaining: taker(12000),
};
const PLAYERS = 4;

interface Row extends PairMatch {
  readonly winner: SeatId;
}

function play(pairId: string, table: string, i: number, seed: number): Row {
  const pair = PAIRS[pairId];
  const stranger = TABLES[table];
  if (pair === undefined || stranger === undefined) throw new Error(`${pairId} ${table}`);
  const first = (i % PLAYERS) as SeatId;
  const second = ((first + 1 + (Math.floor(i / PLAYERS) % (PLAYERS - 1))) % PLAYERS) as SeatId;
  const seats = [0, 1, 2, 3] as const;
  const bots = seats.map((s) =>
    s === first ? pair.seats[0](second) : s === second ? pair.seats[1](first) : stranger(second),
  );
  const run = runMatch(
    {
      players: PLAYERS,
      limitMin: 40,
      bots,
      decisionSec: 20,
      decisionScale: { roll: 0.4, buy: 1, card: 0.75 },
      table: { humans: seats, newcomers: [] },
    },
    seededRng(seed),
  );
  if (run.rejections.length + run.botErrors.length > 0)
    throw new Error(`${pairId}: ${[...run.rejections, ...run.botErrors][0] ?? ''}`);
  const entries = run.journal.map((action) => ({ seq: action.seq, actor: action.by, action }));
  const winner = run.state.result?.ranking[0];
  if (winner === undefined) throw new Error('no result');
  return {
    players: [first, second],
    others: seats.filter((s) => s !== first && s !== second),
    talks: pieceTalks(entries),
    winner,
  };
}

/** Flagged pairs, in hundredths of a percent, over simulated histories drawn from the played matches. */
const HISTORIES = 2000;
/** A pair is judged again after every match over its last matches, as a daily run over 30 days would. */
const WINDOW = 30;

function flaggedAfter(rows: readonly Row[], length: number, ever: boolean, seed: number): number {
  const rng = seededRng(seed);
  let flagged = 0;
  const n = ever ? HISTORIES / 4 : HISTORIES;
  for (let k = 0; k < n; k++) {
    const history = Array.from({ length }, () => rows[rng.int(rows.length)] as Row);
    const hit = ever
      ? history.some(
          (_, i) => judgePair(history.slice(Math.max(0, i + 1 - WINDOW), i + 1)).suspicious,
        )
      : judgePair(history).suspicious;
    if (hit) flagged++;
  }
  return (100 * flagged) / n;
}

function report(dirs: readonly string[]): void {
  const rows = new Map<string, Row[]>();
  for (const dir of dirs)
    for (const file of readdirSync(dir)) {
      const key = file.split('.').slice(0, 2).join('.');
      const lines = readFileSync(join(dir, file), 'utf8').trim().split('\n');
      rows.set(key, [...(rows.get(key) ?? []), ...lines.map((l) => JSON.parse(l) as Row)]);
    }
  console.log('| Pair | Kind | Strangers | Matches | Pair wins | 5 | 10 | 20 | 30 | ever in 60 |');
  console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  const line = (name: string, kind: string, table: string, list: readonly Row[]): void => {
    const wins = list.filter((r) => r.players.includes(r.winner)).length;
    const share = [5, 10, 20, 30].map((n) => flaggedAfter(list, n, false, n).toFixed(1));
    const ever = flaggedAfter(list, 60, true, 60).toFixed(1);
    console.log(
      `| ${[name, kind, table, list.length, ((100 * wins) / list.length).toFixed(0), ...share, ever].join(' | ')} |`,
    );
  };
  for (const [name, { kind }] of Object.entries(PAIRS)) {
    const all: Row[] = [];
    for (const table of Object.keys(TABLES)) {
      const list = rows.get(`${name}.${table}`) ?? [];
      if (list.length === 0) continue;
      line(name, kind, table, list);
      all.push(...list);
    }
    if (name === 'dump67' && all.length > 0) {
      // The two take turns: every other match the other one collects.
      const turns = all.map((r, i): Row => {
        const [a, b] = r.players;
        return Math.floor(i / 2) % 2 === 0 ? r : { ...r, players: [b, a] };
      });
      line('dump67, taking turns', kind, 'both', turns);
    }
  }
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string' },
    matches: { type: 'string', default: '300' },
    seed: { type: 'string', default: '1' },
    part: { type: 'string', default: '0/1' },
  },
});
const [command, ...dirs] = positionals;
if (command === 'play' && values.out !== undefined) {
  const [part = 0, parts = 1] = values.part.split('/').map(Number);
  mkdirSync(values.out, { recursive: true });
  const jobs = Object.keys(PAIRS).flatMap((p) => Object.keys(TABLES).map((t) => [p, t] as const));
  for (const [pair, table] of jobs) {
    const out: string[] = [];
    // The same deals for every pair, so the rows of the report differ by how people play only.
    for (let i = part; i < Number(values.matches); i += parts)
      out.push(JSON.stringify(play(pair, table, i, Number(values.seed) + i)));
    writeFileSync(join(values.out, `${pair}.${table}.${part}.jsonl`), out.join('\n') + '\n');
  }
} else if (command === 'report' && dirs.length > 0) {
  report(dirs);
} else {
  console.error(
    'usage: collusion-sim play --out DIR [--matches N] [--seed N] [--part i/n] | report DIR…',
  );
  process.exit(2);
}
