/**
 * Bot simulation harness for calibration (issue #39; D214, D236, D248, D251). Runs bot-vs-bot matches on the TS
 * engine with room randomness from crypto.randomInt and prints win rates by seat, role and bot, rounds, time and
 * timeout shares. `--record DIR` writes each journal; `--replay FILE` re-runs one on the engine alone.
 *
 *   pnpm --filter @rollisle/bots simulate --players 4 --limit 40 --bots medium --matches 500
 *   pnpm --filter @rollisle/bots simulate --players 4 --bots easy,easy,easy,intermediate --tempo firstGame
 *   pnpm --filter @rollisle/bots simulate --replay sim-out/match-0001.json
 */
import { randomInt } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Action, MatchState, RoleId, SeatId } from '@rollisle/engine';
import { createEasyBot } from '../easy.ts';
import { createExpertBot } from '../expert.ts';
import { createIntermediateBot } from '../intermediate.ts';
import { createMediumBot } from '../medium.ts';
import type { Bot, Rng } from '../types.ts';
import { createExploiterBot } from './exploiter.ts';
import { createNewbieBot } from './newbie.ts';
import { replayJournal, ROLE_IDS, runMatch, TEMPOS, type MatchRun, type Tempo } from './match.ts';
import { formatReport, summarize } from './report.ts';

export const BOT_KINDS = [
  'easy',
  'intermediate',
  'medium',
  'cautious',
  'trader',
  'builder',
  'exploiter',
  'newbie',
] as const;
export type BotKind = (typeof BOT_KINDS)[number];

export function createBot(kind: BotKind): Bot {
  switch (kind) {
    case 'easy':
      return createEasyBot();
    case 'intermediate':
      return createIntermediateBot();
    case 'medium':
      return createMediumBot();
    // The expert bot's three characters (spec §25 З901).
    case 'cautious':
    case 'trader':
    case 'builder':
      return createExpertBot(kind);
    case 'exploiter':
      return createExploiterBot();
    case 'newbie':
      return createNewbieBot();
  }
}

/** Live randomness: crypto.randomInt (AGENTS.md). */
export const cryptoRng: Rng = { int: (n) => randomInt(n) };

export interface SimOptions {
  readonly matches: number;
  readonly players: number;
  readonly limitMin: number;
  readonly tempo: Tempo;
  readonly thinkSec: number;
  /** Bot kind per seat. */
  readonly bots: readonly BotKind[];
  readonly roles: readonly (RoleId | null)[] | null;
  /** Rotate the bot mix by one seat each match, so seat order does not favour a kind. */
  readonly rotate: boolean;
}

export interface SimRecord {
  readonly format: 'rollisle-sim/1';
  readonly options: SimOptions;
  readonly bots: readonly BotKind[];
  readonly journal: readonly Action[];
  readonly final: MatchState;
}

export function simulate(
  o: SimOptions,
  rng: Rng,
  onMatch?: (m: number, run: MatchRun, bots: readonly BotKind[]) => void,
): { runs: MatchRun[]; kinds: BotKind[][] } {
  const runs: MatchRun[] = [];
  const kinds: BotKind[][] = [];
  for (let m = 0; m < o.matches; m++) {
    const shift = o.rotate ? m % o.players : 0;
    const mix = o.bots.map((_, i) => o.bots[(i + o.players - shift) % o.players] as BotKind);
    // Benchmark players stand in for humans; the newbie is a newcomer (К6) and the Builder in «Перша гра».
    const newcomers = mix.flatMap((k, i) => (k === 'newbie' ? [i as SeatId] : []));
    const humans = mix.flatMap((k, i) =>
      k === 'newbie' || k === 'exploiter' ? [i as SeatId] : [],
    );
    const roles =
      o.roles ??
      ((o.tempo === 'firstGame' || o.tempo === 'firstGameRoom') && newcomers.length > 0
        ? mix.map((k): RoleId | null => (k === 'newbie' ? 'builder' : null))
        : null);
    const run = runMatch(
      {
        players: o.players,
        limitMin: o.limitMin,
        bots: mix.map(createBot),
        decisionSec: o.thinkSec,
        tempo: o.tempo,
        // Spec §25 З5: in «Перша гра» easy bots leave the cheapest group to the newcomer.
        table: {
          humans,
          newcomers,
          firstGame:
            (o.tempo === 'firstGame' || o.tempo === 'firstGameRoom') && newcomers.length > 0,
        },
        ...(roles === null ? {} : { roles }),
      },
      rng,
    );
    runs.push(run);
    kinds.push(mix);
    onMatch?.(m, run, mix);
  }
  return { runs, kinds };
}

function list<T extends string>(raw: string, allowed: readonly T[], n: number, what: string): T[] {
  const xs = raw.split(',').map((x) => x.trim());
  for (const x of xs)
    if (!allowed.includes(x as T))
      throw new Error(`unknown ${what} '${x}' (${allowed.join(', ')})`);
  if (xs.length === 1) return Array.from({ length: n }, () => xs[0] as T);
  if (xs.length !== n) throw new Error(`--${what}: give 1 or ${n} values`);
  return xs as T[];
}

export function parseOptions(
  argv: readonly string[],
): SimOptions & { record: string | null; replay: string | null; json: boolean } {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      matches: { type: 'string', default: '200' },
      players: { type: 'string', default: '4' },
      limit: { type: 'string', default: '40' },
      tempo: { type: 'string', default: 'normal' },
      think: { type: 'string' },
      bots: { type: 'string', default: 'medium' },
      roles: { type: 'string' },
      'no-rotate': { type: 'boolean', default: false },
      record: { type: 'string' },
      replay: { type: 'string' },
      json: { type: 'boolean', default: false },
    },
  });
  const players = Number(values.players);
  if (!Number.isInteger(players) || players < 2 || players > 5) throw new Error('--players 2–5');
  const tempo = values.tempo as Tempo;
  if (!TEMPOS.includes(tempo)) throw new Error(`--tempo ${TEMPOS.join('|')}`);
  const roles =
    values.roles === undefined
      ? null
      : list(values.roles, [...ROLE_IDS, '-'] as const, players, 'roles').map((r) =>
          r === '-' ? null : r,
        );
  const matches = Number(values.matches);
  if (!Number.isInteger(matches) || matches < 1) throw new Error('--matches: a whole number ≥ 1');
  // Room settings (engine-draft §2): the match limit is 15–90 min in whole minutes.
  const limitMin = Number(values.limit);
  if (!Number.isInteger(limitMin) || limitMin < 15 || limitMin > 90)
    throw new Error('--limit 15–90 (whole minutes)');
  // D133: bots take 2 s per decision in «Перша гра»; 8 s elsewhere (reference simulations).
  const thinkSec = Number(
    values.think ?? (tempo === 'firstGame' || tempo === 'firstGameRoom' ? 2 : 8),
  );
  if (!Number.isFinite(thinkSec) || thinkSec < 0) throw new Error('--think: seconds ≥ 0');
  return {
    matches,
    players,
    limitMin,
    tempo,
    thinkSec,
    bots: list(values.bots, BOT_KINDS, players, 'bots'),
    roles,
    rotate: !values['no-rotate'],
    record: values.record ?? null,
    replay: values.replay ?? null,
    json: values.json,
  };
}

/** Replays a recorded match and checks that the engine reaches the recorded final state. */
export function verifyRecord(rec: SimRecord): boolean {
  return JSON.stringify(replayJournal(rec.journal)) === JSON.stringify(rec.final);
}

function main(): void {
  const o = parseOptions(process.argv.slice(2));
  if (o.replay !== null) {
    const rec = JSON.parse(readFileSync(o.replay, 'utf8')) as SimRecord;
    const same = verifyRecord(rec);
    console.log(
      `${o.replay}: ${rec.journal.length} actions, replay ${same ? 'matches' : 'DIFFERS from'} the recorded final state`,
    );
    process.exitCode = same ? 0 : 1;
    return;
  }
  if (o.record !== null) mkdirSync(o.record, { recursive: true });
  const { runs, kinds } = simulate(o, cryptoRng, (m, run, bots) => {
    if (o.record === null) return;
    const rec: SimRecord = {
      format: 'rollisle-sim/1',
      options: o,
      bots,
      journal: run.journal,
      final: run.state,
    };
    writeFileSync(
      join(o.record, `match-${String(m + 1).padStart(4, '0')}.json`),
      JSON.stringify(rec),
    );
  });
  const report = summarize(runs, kinds);
  const title = `${o.bots.join(',')} · ${o.limitMin} min · ${o.tempo} · ${o.thinkSec} s/decision`;
  console.log(o.json ? JSON.stringify(report, null, 2) : formatReport(report, title));
  if (report.botErrors > 0 || report.rejections > 0) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1] ?? ''}`) main();
