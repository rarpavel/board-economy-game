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
