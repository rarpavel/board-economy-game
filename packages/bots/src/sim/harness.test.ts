import { describe, expect, it } from 'vitest';
import { cryptoRng, parseOptions, simulate, verifyRecord, type SimRecord } from './cli.ts';
import { replayJournal, runMatch } from './match.ts';
import { formatReport, summarize } from './report.ts';
import { seededRng } from './rng.ts';
import { createMediumBot } from '../medium.ts';

const base = {
  matches: 8,
  players: 3,
  limitMin: 20,
  tempo: 'normal',
  thinkSec: 8,
  bots: ['medium', 'easy', 'intermediate'],
  roles: null,
  rotate: true,
} as const;

describe('simulation harness', () => {
  it('parses players, roles, tempo, limit, bot mix and N', () => {
    const o = parseOptions([
      '--players',
      '3',
      '--bots',
      'easy,medium,exploiter',
      '--roles',
      'builder,-,logist',
      '--tempo',
      'calm',
      '--limit',
      '25',
      '--matches',
      '7',
      '--think',
      '20',
    ]);
    expect(o).toMatchObject({
      players: 3,
      bots: ['easy', 'medium', 'exploiter'],
      roles: ['builder', null, 'logist'],
      tempo: 'calm',
      limitMin: 25,
      matches: 7,
      thinkSec: 20,
      rotate: true,
    });
    expect(() => parseOptions(['--bots', 'genius'])).toThrow(/unknown bots/);
    expect(() => parseOptions(['--players', '6'])).toThrow();
    expect(() => parseOptions(['--limit', '10'])).toThrow(/--limit/);
    expect(() => parseOptions(['--limit', '40.5'])).toThrow(/--limit/);
    expect(() => parseOptions(['--matches', '0'])).toThrow(/--matches/);
    expect(() => parseOptions(['--matches', 'x'])).toThrow(/--matches/);
    expect(() => parseOptions(['--think', '-1'])).toThrow(/--think/);
    expect(parseOptions([]).thinkSec).toBe(8);
    expect(parseOptions(['--tempo', 'firstGame']).thinkSec).toBe(2);
  });

  it('runs matches with crypto.randomInt and reports seats, roles, bots, rounds and timeouts', () => {
    const { runs, kinds } = simulate(base, cryptoRng);
    const r = summarize(runs, kinds);
    expect(r.matches).toBe(8);
    expect(r.seatWinShare.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(Object.values(r.botWinShare).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(Object.keys(r.botIndex).sort()).toEqual(['easy', 'intermediate', 'medium']);
    expect(r.rounds.mean).toBeGreaterThan(5);
    expect(r.botErrors + r.rejections).toBe(0);
    expect(formatReport(r, 't')).toMatch(/wins by seat: .*\nwins by bot: .*\nrole index/);
  });

  it('forces roles when asked', () => {
    const { runs } = simulate(
      { ...base, matches: 2, roles: ['builder', 'financier', 'traveler'] },
      seededRng(3),
    );
    for (const run of runs)
      expect(run.state.seats.map((p) => p.role)).toEqual(['builder', 'financier', 'traveler']);
  });

  it('a slow seat runs out of «Запас» and the room finishes its turns with timeouts; without timers it never does', () => {
    const bots = () => [createMediumBot(), createMediumBot()];
    const slow = runMatch(
      { players: 2, limitMin: 20, bots: bots(), thinkSec: [45, 8] },
      seededRng(11),
    );
    expect(slow.rejections).toEqual([]);
    expect(slow.seats[0]?.timeoutTurns).toBeGreaterThan(0);
    expect(slow.seats[1]?.timeoutTurns).toBe(0);
    expect(slow.journal.some((a) => a.type === 'SYS_TIMEOUT')).toBe(true);
    const calm = runMatch(
      { players: 2, limitMin: 20, bots: bots(), thinkSec: [45, 8], tempo: 'noTimers' },
      seededRng(11),
    );
    expect(calm.seats.every((s) => s.timeoutTurns === 0 && s.defaultTurns === 0)).toBe(true);
    expect(calm.journal.some((a) => a.type === 'SYS_EMERGENCY_TIME')).toBe(false);
  });

  it('after «Запас» a turn has 12 s, 24 s in calm tempo (D219, D253)', () => {
    const bots = () => [createMediumBot(), createMediumBot()];
    // 20 s per decision: once «Запас» is gone the roll misses 12 s but fits 24 s. Seed 1: a match long enough to use
    // up «Запас» with the bots of config 1.2.0 (D269; seed 5 ended with 16 s of it left).
    const normal = runMatch(
      { players: 2, limitMin: 20, bots: bots(), thinkSec: [20, 8] },
      seededRng(1),
    );
    const calm = runMatch(
      { players: 2, limitMin: 20, bots: bots(), thinkSec: [20, 8], tempo: 'calm' },
      seededRng(1),
    );
    expect(normal.rejections).toEqual([]);
    expect(calm.rejections).toEqual([]);
    expect(normal.seats[0]?.timeoutTurns).toBeGreaterThan(0);
    expect(calm.seats[0]?.zapasLeftSec).toBe(0);
    expect(calm.seats[0]?.timeoutTurns).toBe(0);
  });

  it('«Перша гра»: no turn timer, bots 2 s per decision, the clock counts real time (D45, D133)', () => {
    const bots = () => [createMediumBot(), createMediumBot(), createMediumBot()];
    const run = runMatch(
      { players: 3, limitMin: 20, bots: bots(), tempo: 'firstGame' },
      seededRng(9),
    );
    expect(run.rejections).toEqual([]);
    expect(run.seats.every((s) => s.defaultTurns === 0 && s.zapasLeftSec === Infinity)).toBe(true);
    expect(run.clockSec).toBe(run.realSec);
    const slow = runMatch(
      { players: 3, limitMin: 20, bots: bots(), tempo: 'firstGame', decisionSec: 20 },
      seededRng(9),
    );
    expect(slow.seats.every((s) => s.defaultTurns === 0)).toBe(true);
    expect(slow.clockSec).toBe(slow.realSec);
    expect(slow.journal.some((a) => a.type === 'SYS_EMERGENCY_TIME')).toBe(false);
  });

  it('re-runs a recorded journal deterministically, without seed or bots', () => {
    const { runs, kinds } = simulate({ ...base, matches: 3 }, cryptoRng);
    runs.forEach((run, m) => {
      const rec: SimRecord = JSON.parse(
        JSON.stringify({
          format: 'rollisle-sim/1',
          options: base,
          bots: kinds[m],
          journal: run.journal,
          final: run.state,
        }),
      ) as SimRecord;
      expect(verifyRecord(rec)).toBe(true);
      expect(replayJournal(rec.journal)).toEqual(run.state);
    });
    const broken = JSON.parse(
      JSON.stringify({ journal: runs[0]?.journal, final: { ...runs[0]?.state, round: 999 } }),
    ) as SimRecord;
    expect(verifyRecord(broken)).toBe(false);
  });
});
