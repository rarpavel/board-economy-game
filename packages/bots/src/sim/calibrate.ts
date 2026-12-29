/**
 * Stage A calibration on the TS engine (issue #59; spec §16в step 2, D214, D248, D251, D236, D140, D152). Prints
 * the report tables in Markdown; docs/specs/59-stage-a-calibration.md records one run.
 *
 *   pnpm --filter @rollisle/bots calibrate            # 400 matches per cell
 *   pnpm --filter @rollisle/bots calibrate --matches 100
 *   pnpm --filter @rollisle/bots calibrate --gate         # #98 bot levels, writes docs/specs/98-bot-calibration-report.md
 */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { RoleId, SeatId } from '@rollisle/engine';
import { createEasyBot } from '../easy.ts';
import { createMediumBot } from '../medium.ts';
import type { Bot, Rng, Table } from '../types.ts';
import { cryptoRng } from './cli.ts';
import { createExploiterBot } from './exploiter.ts';
import { ANIM, ROLE_IDS, runMatch, type AnimTable, type MatchRun, type Tempo } from './match.ts';
import { createNewbieBot } from './newbie.ts';
import {
  formatGateReport,
  GATE_CELLS,
  GATE_MATCHES,
  EASY_TABLE_CELLS,
  EXPERT_CELLS,
  NO_TRADE_CELLS,
  EXPLOIT_CELLS,
  FRIENDS_TABLE_CELLS,
  HUMAN_TABLE_CELLS,
  playCell,
  REPORT_PATH,
} from './gate.ts';
import { summarize } from './report.ts';

/** D4-M6: roll and move overlapped with the camera, ≈5.4 min instead of 10 per 40-min match on 4 players. */
export const ANIM_OVERLAP: AnimTable = { ...ANIM, roll: 2.2, camera: 0 };
/** People at the table (reference room.py `time2`): roll 0.4, purchase 1.0, card 0.75 of the decision time. */
export const PEOPLE = { roll: 0.4, buy: 1, card: 0.75 } as const;
/** Р6-К7: roles that play themselves. */
const SIMPLE: readonly RoleId[] = ['builder', 'logist', 'traveler'];

interface Cell {
  readonly players: number;
  readonly limitMin: number;
  readonly think?: number;
  readonly tempo?: Tempo;
  readonly anim?: AnimTable;
  /** Seat m of the focus player and its bots; default all medium, no focus. */
  readonly lineup?: (m: number) => {
    bots: Bot[];
    focus: SeatId;
    roles?: (RoleId | null)[];
    table?: Table;
  };
}

interface CellResult {
  readonly runs: MatchRun[];
  readonly focusWins: number;
}

function play(cell: Cell, n: number, rng: Rng): CellResult {
  const runs: MatchRun[] = [];
  let focusWins = 0;
  for (let m = 0; m < n; m++) {
    const line = cell.lineup?.(m) ?? {
      bots: Array.from({ length: cell.players }, () => createMediumBot()),
      focus: 0 as SeatId,
    };
    const run = runMatch(
      {
        players: cell.players,
        limitMin: cell.limitMin,
        bots: line.bots,
        // D133: bots take 2 s per decision in «Перша гра».
        decisionSec: cell.think ?? (cell.tempo === 'firstGame' ? 2 : 8),
        ...(cell.think === undefined ? {} : { decisionScale: PEOPLE }),
        ...(cell.tempo === undefined ? {} : { tempo: cell.tempo }),
        ...(cell.anim === undefined ? {} : { anim: cell.anim }),
        ...(line.roles === undefined ? {} : { roles: line.roles }),
        ...(line.table === undefined ? {} : { table: line.table }),
      },
      rng,
    );
    if (run.rejections.length > 0 || run.botErrors.length > 0)
      throw new Error(`calibration run broke: ${[...run.rejections, ...run.botErrors][0]}`);
    runs.push(run);
    if (run.state.result?.ranking[0] === line.focus) focusWins += 1;
  }
  return { runs, focusWins };
}

const pct = (x: number): string => `${(100 * x).toFixed(1)}`;
const kindsOf = (runs: readonly MatchRun[], players: number): string[][] =>
  runs.map(() => Array.from({ length: players }, () => 'medium'));

/** One seat plays `focus`, the rest medium; the seat rotates. */
function oneOf(players: number, focus: () => Bot, role?: (m: number) => RoleId | null) {
  return (m: number) => {
    const seat = (m % players) as SeatId;
    const bots = Array.from({ length: players }, (_, i) =>
      i === seat ? focus() : createMediumBot(),
    );
    const r = role?.(m) ?? null;
    return {
      bots,
      focus: seat,
      ...(r === null ? {} : { roles: bots.map((_, i) => (i === seat ? r : null)) }),
      table: { humans: [seat], newcomers: [] },
    };
  };
}

export function calibrate(n: number, rng: Rng, log: (line: string) => void): void {
  log(
    `Matches per cell: ${n}. Bots: medium, 8 s per decision; «people» = 20 or 30 s per purchase, 0.4 of it per roll, 0.75 per card (reference room.py time2, D136).`,
  );

  // 1. Seats, rounds, clock and roles by limit (D214, D248, D136).
  log('\n### Seats, rounds and roles by limit (medium bots, people tempo 20 s)\n');
  log('| players | limit | seats, % | rounds | clock / real, min | roles (index) |');
  log('|---|---|---|---|---|---|');
  for (const limitMin of [15, 20, 40, 90]) {
    for (const players of [2, 3, 4, 5]) {
      const { runs } = play({ players, limitMin, think: 20 }, n, rng);
      const r = summarize(runs, kindsOf(runs, players));
      const roles = ROLE_IDS.map((x) => `${x.slice(0, 4)} ${(r.roleIndex[x] ?? 0).toFixed(2)}`);
      log(
        `| ${players} | ${limitMin} | ${r.seatWinShare.map(pct).join(' / ')} | ${r.rounds.mean.toFixed(1)} | ${r.clockMin.mean.toFixed(1)} / ${r.realMin.mean.toFixed(1)} | ${roles.join(', ')} |`,
      );
    }
  }

  // 2. Traveler (D140): 20 min on 4 players, duel 30 min; bot tempo 8 s as in the reference.
  log('\n### Traveler (D140)\n');
  log('| table | traveler index | role range |');
  log('|---|---|---|');
  for (const [players, limitMin] of [
    [4, 20],
    [2, 30],
  ] as const) {
    const { runs } = play({ players, limitMin }, n, rng);
    const r = summarize(runs, kindsOf(runs, players));
    const idx = ROLE_IDS.map((x) => r.roleIndex[x] ?? 0);
    log(
      `| ${players}p ${limitMin} min | ${(r.roleIndex.traveler ?? 0).toFixed(2)} | ${Math.min(...idx).toFixed(2)}–${Math.max(...idx).toFixed(2)} |`,
    );
  }

  // 3. Duel 15 min: a player who never builds (D214: +4.2…+4.7 in the reference).
  const noBuild = play(
    { players: 2, limitMin: 15, lineup: oneOf(2, () => createMediumBot({ buildReserve: 1e9 })) },
    n,
    rng,
  );
  log('\n### Duel 15 min, never builds (D214)\n');
  log(`Non-builder wins ${pct(noBuild.focusWins / n)}% (fair 50).`);

  // 4. Hardball 90 min on 3 players (D214: +17.3 in the reference).
  const hard = play(
    { players: 3, limitMin: 90, lineup: oneOf(3, () => createExploiterBot({ buys: false })) },
    n,
    rng,
  );
  log('\n### Hardball 90 min, 3 players (D214)\n');
  log(`Hardball (never sells) wins ${pct(hard.focusWins / n)}% (fair 33.3).`);

  // 5. Simple role for a newcomer (Р6-К7, D214: +2…5 p.p.). Newcomer stand-in against medium bots, 40 min, 4p.
  log('\n### Simple role for a newcomer (Р6-К7, D214)\n');
  const hard3 = ['negotiator', 'auctioneer', 'financier'] as const;
  const simple = play(
    {
      players: 4,
      limitMin: 40,
      think: 20,
      lineup: oneOf(
        4,
        () => createNewbieBot(),
        (m) => SIMPLE[m % 3] ?? null,
      ),
    },
    n,
    rng,
  );
  const other = play(
    {
      players: 4,
      limitMin: 40,
      think: 20,
      lineup: oneOf(
        4,
        () => createNewbieBot(),
        (m) => hard3[m % 3] ?? null,
      ),
    },
    n,
    rng,
  );
  log(
    `Newcomer stand-in wins ${pct(simple.focusWins / n)}% with a simple role, ${pct(other.focusWins / n)}% with another role (Δ ${((100 * (simple.focusWins - other.focusWins)) / n).toFixed(1)} p.p.).`,
  );

  // 6. Easy bot (D152, D133): newcomer stand-in vs 3 easy bots in «Перша гра».
  const first = play(
    {
      players: 4,
      limitMin: 20,
      tempo: 'firstGame',
      lineup: (m) => {
        const seat = (m % 4) as SeatId;
        const bots = [0, 1, 2, 3].map((i) => (i === seat ? createNewbieBot() : createEasyBot()));
        return {
          bots,
          focus: seat,
          roles: bots.map((_, i) => (i === seat ? 'builder' : null)),
          table: { humans: [seat], newcomers: [seat] },
        };
      },
    },
    n,
    rng,
  );
  log('\n### Easy bot, «Перша гра» (D152, D133)\n');
  log(`Newcomer stand-in wins ${pct(first.focusWins / n)}% (target 35–45).`);

  // 7. Timeouts at a slow table (D248, D251): share of turns the room finishes by defaults.
  log('\n### Slow tables (D248, D251)\n');
  log('| table | turns finished by defaults, % | timeouts before roll, % | real / limit |');
  log('|---|---|---|---|');
  for (const [players, think] of [
    [4, 20],
    [4, 30],
    [5, 30],
    [2, 30],
    [4, 45],
  ] as const) {
    const { runs } = play({ players, limitMin: 40, think }, n, rng);
    const r = summarize(runs, kindsOf(runs, players));
    log(
      `| ${players}p 40 min, ${think} s | ${pct(r.defaultTurnShare)} | ${pct(r.timeoutShare)} | ${(r.realMin.mean / 40).toFixed(2)} |`,
    );
  }

  // 8. Animation table (D236, D4-M6): rounds per 40-min match with 4 s rolls vs overlapped rolls.
  log('\n### Rounds per 40-min match by animation table (D236, D4-M6), people tempo 20 s\n');
  log('| players | D236 (roll 4 s, camera 1 s) | overlap (roll 2.2 s, camera 0) |');
  log('|---|---|---|');
  for (const players of [2, 3, 4, 5]) {
    const a = play({ players, limitMin: 40, think: 20 }, n, rng);
    const b = play({ players, limitMin: 40, think: 20, anim: ANIM_OVERLAP }, n, rng);
    const ra = summarize(a.runs, kindsOf(a.runs, players)).rounds.mean;
    const rb = summarize(b.runs, kindsOf(b.runs, players)).rounds.mean;
    log(`| ${players} | ${ra.toFixed(1)} | ${rb.toFixed(1)} |`);
  }
}

if (import.meta.url === `file://${process.argv[1] ?? ''}`) {
  const { values } = parseArgs({
    options: { matches: { type: 'string' }, gate: { type: 'boolean', default: false } },
  });
  const n = Number(values.matches ?? (values.gate ? GATE_MATCHES : 400));
  if (!Number.isInteger(n) || n < 1) throw new Error('--matches: a whole number ≥ 1');
  const out = (line: string): void => {
    process.stdout.write(`${line}\n`);
  };
  if (values.gate) {
    const results = [
      ...GATE_CELLS,
      ...HUMAN_TABLE_CELLS,
      ...FRIENDS_TABLE_CELLS,
      ...EXPLOIT_CELLS,
      ...EASY_TABLE_CELLS,
      ...NO_TRADE_CELLS,
      ...EXPERT_CELLS,
    ].map((cell) => {
      const r = playCell(cell, n >= GATE_MATCHES ? Math.max(n, cell.matches ?? n) : n, cryptoRng);
      out(
        `${cell.id}: ${r.share.toFixed(1)}% (${r.low.toFixed(1)}–${r.high.toFixed(1)}), N ${r.n}`,
      );
      return r;
    });
    const report = formatGateReport(results, new Date().toISOString().slice(0, 10));
    // #98: the committed report is a gate run; a shorter look is printed only.
    if (n >= GATE_MATCHES) writeFileSync(new URL(REPORT_PATH, import.meta.url), report);
    out(report);
    if (results.some((r) => r.pass === false)) process.exitCode = 1;
  } else {
    calibrate(n, cryptoRng, out);
  }
}
