/**
 * Gate C calibration of the bot levels (issue #98; spec §12, D133, D214). Measures the frozen config.ts against
 * the targets with benchmark stand-ins and writes docs/specs/98-bot-calibration-report.md.
 *
 *   pnpm --filter @rollisle/bots calibrate --gate                 # 1 600 matches per cell (≈ 30 min)
 *   pnpm --filter @rollisle/bots calibrate --gate --matches 200   # quick look, report not written
 */
import type { RoleId, SeatId } from '@rollisle/engine';
import { BOTS_CONFIG, BOTS_CONFIG_VERSION } from '../config.ts';
import { createBot } from '../create.ts';
import { dealStyles } from '../styles.ts';
import type { Bot, BotLevel, Rng, Table } from '../types.ts';
import { createMediumBot } from '../medium.ts';
import { createExploiterBot } from './exploiter.ts';
import { runMatch, type Tempo } from './match.ts';
import { createNewbieBot, POST_FIRST_GAME } from './newbie.ts';
import { createSwapfitBot } from './swapfit.ts';

/** People at the table (reference room.py `time2`), as in the stage A calibration (#59). */
const PEOPLE = { roll: 0.4, buy: 1, card: 0.75 } as const;
/** Seconds a person takes per purchase decision (#59 «people tempo»). */
const HUMAN_SEC = 20;
/**
 * Room bots act 2 s after a decision reaches them (server BOT_DELAY_MS, D133). Rolls and ends of turn take 0.7 s
 * since D133 ✎ 20.12; with PEOPLE the gate charges a roll 2 s × 0.4 = 0.8 s and an end of turn nothing, close enough.
 */
const ROOM_BOT_SEC = 2;
/** Report path, relative to this file. */
export const REPORT_PATH = '../../../../docs/specs/98-bot-calibration-report.md';
/** Matches per cell for the gate: a seat share then has a standard error ≈ 1 p.p. */
export const GATE_MATCHES = 1600;

export interface GateCell {
  readonly id: string;
  readonly what: string;
  readonly players: number;
  readonly limitMin: number;
  readonly tempo: Tempo;
  /** The measured seat: a stand-in for a person, or the bot side (M1). */
  readonly focus: () => Bot;
  readonly bots: BotLevel;
  readonly focusRole?: RoleId;
  readonly newcomer: boolean;
  /**
   * Whether the share counts the focus seat's wins, the bots' wins, or matches in which nobody built a level at a
   * table with the focus seat as a person (spec §25 З100: code audit r2 H1 went unseen while the gate counted wins only).
   */
  readonly measure: 'focus' | 'bots' | 'noBuild';
  readonly opponent?: () => Bot;
  /** A second person at the table, across from the focus seat (spec §25 З190: a friends' room plays the easy bots). */
  readonly friend?: () => Bot;
  readonly people: boolean;
  /** Inclusive target band, percent; null = report only. */
  readonly band: readonly [number, number] | null;
  /**
   * Matches in a gate run, when not GATE_MATCHES: a cell whose true share sits near an edge of its band needs a
   * narrower interval to stop failing by chance (spec §25 З197: I1).
   */
  readonly matches?: number;
}

/** «Swapfit» may win up to 7 p.p. above the fair share (D360; it was +18 p.p. on 4 players with config 1.2.0). */
const SWAPFIT_BANDS: Readonly<Record<2 | 4, readonly [number, number]>> = {
  2: [0, 57],
  4: [0, 32],
};

export const GATE_CELLS: readonly GateCell[] = [
  {
    id: 'E1',
    what: 'newcomer vs 3 easy, «Перша гра» room timing, 20 min, Builder',
    players: 4,
    limitMin: 20,
    tempo: 'firstGameRoom',
    focus: () => createNewbieBot(),
    bots: 'easy',
    focusRole: 'builder',
    newcomer: true,
    measure: 'focus',
    people: true,
    band: [35, 45],
  },
  {
    id: 'I1',
    what: 'after the first game vs 3 intermediate, 4 players, 40 min, normal tempo',
    players: 4,
    limitMin: 40,
    tempo: 'normal',
    focus: () => createNewbieBot(POST_FIRST_GAME),
    bots: 'intermediate',
    newcomer: false,
    measure: 'focus',
    people: true,
    band: [25, 30],
    // Spec §25 З197 (#846): ≈28% with 1600 matches (±2.2) still fell outside 25–30 in about one run in ten.
    matches: 4 * GATE_MATCHES,
  },
  {
    id: 'I2',
    what: 'after the first game vs 1 intermediate, duel, 40 min, normal tempo',
    players: 2,
    limitMin: 40,
    tempo: 'normal',
    focus: () => createNewbieBot(POST_FIRST_GAME),
    bots: 'intermediate',
    newcomer: false,
    measure: 'focus',
    people: true,
    band: null,
  },
  {
    id: 'M1',
    what: 'medium vs the exploiter, duel, 40 min, bots 8 s (criterion of #37)',
    players: 2,
    limitMin: 40,
    tempo: 'normal',
    focus: () => createExploiterBot(),
    bots: 'medium',
    newcomer: false,
    measure: 'bots',
    people: false,
    band: [40, 100],
  },
];

/**
 * Spec §25 З100 (D360, code audit r2 H1, H2): tables with a person, as the room deals them. Run with `GATE_CELLS` by
 * `calibrate --gate`; the spec puts matches without a group at 1–2% (D146), so a table with a person where nobody
 * builds stays rare; a seat that buys group pieces with a decent cell plus cash stays near its fair share.
 */
export const HUMAN_TABLE_CELLS: readonly GateCell[] = [
  ...([3, 4, 5] as const).map((players): GateCell => ({
    id: `B${players}`,
    what: `after the first game vs ${players - 1} intermediate, ${players} players, 40 min`,
    players,
    limitMin: 40,
    tempo: 'normal',
    focus: () => createNewbieBot(POST_FIRST_GAME),
    bots: 'intermediate',
    newcomer: false,
    measure: 'noBuild',
    people: true,
    band: [0, 10],
  })),
  {
    id: 'I3',
    what: 'after the first game vs 2 intermediate, 3 players, 40 min, normal tempo',
    players: 3,
    limitMin: 40,
    tempo: 'normal',
    focus: () => createNewbieBot(POST_FIRST_GAME),
    bots: 'intermediate',
    newcomer: false,
    measure: 'focus',
    people: true,
    band: null,
  },
  {
    id: 'I4',
    what: 'after the first game vs 3 intermediate, 4 players, 20 min, normal tempo',
    players: 4,
    limitMin: 20,
    tempo: 'normal',
    focus: () => createNewbieBot(POST_FIRST_GAME),
    bots: 'intermediate',
    newcomer: false,
    measure: 'focus',
    people: true,
    band: null,
  },
  ...([2, 4] as const).map((players): GateCell => ({
    id: `X${players}`,
    what: `«swapfit» (a decent cell plus cash for the third piece) vs ${players - 1} intermediate, ${players} players, 40 min`,
    players,
    limitMin: 40,
    tempo: 'normal',
    focus: () => createSwapfitBot(),
    bots: 'intermediate',
    newcomer: false,
    measure: 'focus',
    people: true,
    band: SWAPFIT_BANDS[players],
  })),
];

/**
 * Spec §25 З190 (D450): the exploiter (buys every third piece at 1.45×, never sells) with a friend at medium's level
 * against easy bots. Before the fix it won 76 / 80 / 87%; the band lets it win at most 14–15 p.p. above an
 * ordinary person in the same seat (two medium-level persons win 49 / 44 / 40% there).
 */
const PEOPLE_EXPLOIT_BANDS: Readonly<Record<3 | 4 | 5, readonly [number, number]>> = {
  3: [0, 64],
  4: [0, 58],
  5: [0, 55],
};

/** Gate cells of friends' rooms: two people, the rest easy bots (D120, З190). */
export const FRIENDS_TABLE_CELLS: readonly GateCell[] = ([3, 4, 5] as const).map(
  (players): GateCell => ({
    id: `Y${players}`,
    what: `exploiter with a medium-level friend vs ${players - 2} easy, ${players} players, 40 min`,
    players,
    limitMin: 40,
    tempo: 'normal',
    focus: () => createExploiterBot(),
    friend: () => createMediumBot(),
    bots: 'easy',
    newcomer: false,
    measure: 'focus',
    people: true,
    band: PEOPLE_EXPLOIT_BANDS[players],
  }),
);

/**
 * Code audit r3 L1 (spec §25 З193, D453): the exploiter alone against intermediate bots, to see it if it grows. After
 * spec §25 З100 it won 45.6 / 35.0 / 26.0% on 3 / 4 / 5 players, 1.5–2.8 p.p. above an ordinary person (an accepted
 * risk, D106, D137); the band lets it win at most ~10 p.p. more.
 */
const EXPLOIT_BANDS: Readonly<Record<3 | 4 | 5, readonly [number, number]>> = {
  3: [0, 56],
  4: [0, 45],
  5: [0, 36],
};

export const EXPLOIT_CELLS: readonly GateCell[] = ([3, 4, 5] as const).map((players): GateCell => ({
  id: `Z${players}`,
  what: `exploiter vs ${players - 1} intermediate, ${players} players, 40 min`,
  players,
  limitMin: 40,
  tempo: 'normal',
  focus: () => createExploiterBot(),
  bots: 'intermediate',
  newcomer: false,
  measure: 'focus',
  people: true,
  band: EXPLOIT_BANDS[players],
}));

/**
 * Spec §25 З195 (D455, code audit r4 M2): matches with no level built at tables of easy bots, a person after the first
 * game alone (C4) or two of them (D4, D5). Before З195: 41.5 / 15.2 / 26.8%.
 */
export const EASY_TABLE_CELLS: readonly GateCell[] = [
  {
    id: 'C4',
    what: 'after the first game vs 3 easy, 4 players, 40 min',
    players: 4,
    limitMin: 40,
    tempo: 'normal',
    focus: () => createNewbieBot(POST_FIRST_GAME),
    bots: 'easy',
    newcomer: false,
    measure: 'noBuild',
    people: true,
    band: [0, 15],
  },
  ...([4, 5] as const).map((players): GateCell => ({
    id: `D${players}`,
    what: `two people after the first game vs ${players - 2} easy, ${players} players, 40 min`,
    players,
    limitMin: 40,
    tempo: 'normal',
    focus: () => createNewbieBot(POST_FIRST_GAME),
    friend: () => createNewbieBot(POST_FIRST_GAME),
    bots: 'easy',
    newcomer: false,
    measure: 'noBuild',
    people: true,
    band: [0, 15],
  })),
  {
    // Code audit r4 L2 (report only): the friend is a person after the first game, who sells anything from 1.1×.
    id: 'W4',
    what: 'exploiter with a friend after the first game vs 2 easy, 4 players, 40 min',
    players: 4,
    limitMin: 40,
    tempo: 'normal',
    focus: () => createExploiterBot(),
    friend: () => createNewbieBot(POST_FIRST_GAME),
    bots: 'easy',
    newcomer: false,
    measure: 'focus',
    people: true,
    band: null,
  },
];

/**
 * Spec §25 З361 (D621; code audit r5 M1), report only: a person who never offers a trade against easy bots, which
 * trade among themselves since З195. The fair share is 25%; the hint «Збери групу» now comes back until the first deal,
 * which the stand-in ignores, so this cell shows the floor.
 */
export const NO_TRADE_CELLS: readonly GateCell[] = [
  {
    id: 'N4',
    what: 'a person who never offers a trade vs 3 easy, 4 players, 40 min',
    players: 4,
    limitMin: 40,
    tempo: 'normal',
    focus: () => createNewbieBot({ offerPct: 0 }),
    bots: 'easy',
    newcomer: false,
    measure: 'focus',
    people: true,
    band: null,
  },
];

/**
 * Spec §25 З900 (D1160): the expert level against the level below, as the room deals its characters. A medium bot
 * takes one seat and the share counts the expert bots' wins, so a fair share is 50 / 67 / 75 / 80%. The margin is
 * smallest in a duel: there a trade helps the other side as much.
 */
const EXPERT_BANDS: Readonly<Record<2 | 3 | 4 | 5, readonly [number, number]>> = {
  2: [45, 100],
  3: [70, 100],
  4: [80, 100],
  5: [84, 100],
};

export const EXPERT_CELLS: readonly GateCell[] = [
  ...([2, 3, 4, 5] as const).map((players): GateCell => ({
    id: `T${players}`,
    what: `${players - 1} expert vs 1 medium, ${players} players, 40 min, the experts' wins`,
    players,
    limitMin: 40,
    tempo: 'normal',
    focus: () => createMediumBot(),
    bots: 'expert',
    newcomer: false,
    measure: 'bots',
    people: true,
    band: EXPERT_BANDS[players],
  })),
  {
    id: 'P4',
    what: 'after the first game vs 3 expert, 4 players, 40 min',
    players: 4,
    limitMin: 40,
    tempo: 'normal',
    focus: () => createNewbieBot(POST_FIRST_GAME),
    bots: 'expert',
    newcomer: false,
    measure: 'focus',
    people: true,
    band: null,
  },
  {
    id: 'K4',
    what: 'exploiter vs 3 expert, 4 players, 40 min',
    players: 4,
    limitMin: 40,
    tempo: 'normal',
    focus: () => createExploiterBot(),
    bots: 'expert',
    newcomer: false,
    measure: 'focus',
    people: true,
    band: [0, 30],
  },
  {
    id: 'G4',
    what: 'after the first game vs 3 expert, 4 players, 40 min',
    players: 4,
    limitMin: 40,
    tempo: 'normal',
    focus: () => createNewbieBot(POST_FIRST_GAME),
    bots: 'expert',
    newcomer: false,
    measure: 'noBuild',
    people: true,
    band: [0, 10],
  },
];

export interface GateResult {
  readonly cell: GateCell;
  readonly n: number;
  readonly wins: number;
  readonly share: number;
  /** 95% normal interval of the share, percent. */
  readonly low: number;
  readonly high: number;
  /** Point estimate inside the band and the interval overlaps it (null band = report only). */
  readonly pass: boolean | null;
}

export function playCell(cell: GateCell, n: number, rng: Rng): GateResult {
  let wins = 0;
  for (let m = 0; m < n; m++) {
    const seat = (m % cell.players) as SeatId;
    const friend =
      cell.friend === undefined
        ? null
        : (((m + Math.floor(cell.players / 2)) % cell.players) as SeatId);
    // Spec §25 З901: the room deals the expert bots their characters.
    const styles =
      cell.bots === 'expert'
        ? dealStyles(
            `gate-${m}`,
            Array.from({ length: cell.players }, (_, i) => i as SeatId).filter(
              (i) => i !== seat && i !== friend,
            ),
          )
        : undefined;
    const bots = Array.from({ length: cell.players }, (_, i) =>
      i === seat
        ? cell.focus()
        : i === friend && cell.friend
          ? cell.friend()
          : createBot(cell.bots, styles?.get(i as SeatId)),
    );
    const people = friend === null ? [seat] : [seat, friend];
    // M1 is a bot-only table (#37); a stand-in sits as a human, a newcomer in E1 (issue #163, К6).
    const table: Table =
      cell.measure !== 'bots'
        ? { humans: people, newcomers: cell.newcomer ? [seat] : [] }
        : { humans: [], newcomers: [] };
    const run = runMatch(
      {
        players: cell.players,
        limitMin: cell.limitMin,
        bots,
        tempo: cell.tempo,
        table,
        ...(cell.people
          ? {
              thinkSec: bots.map((_, i) =>
                people.includes(i as SeatId) ? HUMAN_SEC : ROOM_BOT_SEC,
              ),
              decisionScale: PEOPLE,
            }
          : {}),
        ...(cell.focusRole === undefined
          ? {}
          : { roles: bots.map((_, i) => (i === seat ? (cell.focusRole ?? null) : null)) }),
      },
      rng,
    );
    if (run.rejections.length > 0 || run.botErrors.length > 0)
      throw new Error(`gate run broke: ${[...run.rejections, ...run.botErrors][0]}`);
    const focusWon = run.state.result?.ranking[0] === seat;
    const counts =
      cell.measure === 'noBuild'
        ? !run.journal.some((a) => a.type === 'BUILD' || a.type === 'BUILD_BASKET')
        : cell.measure === 'focus'
          ? focusWon
          : !focusWon;
    if (counts) wins += 1;
  }
  const p = wins / n;
  const half = 1.96 * Math.sqrt((p * (1 - p)) / n);
  const share = 100 * p;
  const low = 100 * Math.max(0, p - half);
  const high = 100 * Math.min(1, p + half);
  const pass =
    cell.band === null
      ? null
      : share >= cell.band[0] &&
        share <= cell.band[1] &&
        high >= cell.band[0] &&
        low <= cell.band[1];
  return { cell, n, wins, share, low, high, pass };
}

/** The params block of the report; config.test.ts parses it back and compares it with BOTS_CONFIG. */
export function paramsBlock(): string {
  return ['```json', JSON.stringify(BOTS_CONFIG, null, 2), '```'].join('\n');
}

export function formatGateReport(results: readonly GateResult[], date: string): string {
  const f = (x: number): string => x.toFixed(1);
  const lines = [
    '# 98 · Bot calibration report',
    '',
    `Written by \`pnpm --filter @rollisle/bots calibrate --gate\` (issue #98). Bots config **${BOTS_CONFIG_VERSION}**, ${date}. Randomness: crypto.randomInt.`,
    '',
    `Stand-ins (benchmark only, \`packages/bots/src/sim/\`): newcomer = \`newbie\` (hints 60/70%, accepts from 1.2×); after the first game = \`newbie\` with \`POST_FIRST_GAME\` (hints 80/85%, accepts from 1.1×). A stand-in decides in ${HUMAN_SEC} s per purchase (0.4 of it per roll, 0.75 per card, as in #59); room bots act in ${ROOM_BOT_SEC} s (server \`BOT_DELAY_MS\`). The measured seat rotates. Pass = the point estimate is inside the band and the 95% interval overlaps it.`,
    '',
    // Spec §25 З362 (D622; code audit r5 L1): what this simulator leaves out of the real room.
    'Not the room: a 40-min room plays about 74 rounds against about 59 here (the room plays animations faster than the D236 clock table), and there is no trade gate (D25), so the exploiter cells (Z, W) overstate the threat; code audit r5 measured the exploiter vs 3 intermediate at 14.8% in the room against 33.5% here. After the first game vs 3 intermediate agreed: 26.5% in the room, I1 here.',
    '',
    '| cell | table | N | share, % | 95% interval | target | result |',
    '|---|---|---|---|---|---|---|',
    ...results.map((r) => {
      const who =
        r.cell.measure === 'bots'
          ? `${r.cell.bots} bot wins`
          : r.cell.measure === 'noBuild'
            ? 'no level built'
            : 'stand-in wins';
      const b = r.cell.band;
      const target = b === null ? 'report only' : b[1] === 100 ? `≥${b[0]}` : `${b[0]}–${b[1]}`;
      const res = r.pass === null ? '–' : r.pass ? 'pass' : '**fail**';
      return `| ${r.cell.id} | ${r.cell.what}; ${who} | ${r.n} | ${f(r.share)} | ${f(r.low)}–${f(r.high)} | ${target} | ${res} |`;
    }),
    '',
    '## Frozen parameters',
    '',
    paramsBlock(),
    '',
  ];
  return lines.join('\n');
}
