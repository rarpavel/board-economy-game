import { describe, expect, it } from 'vitest';
import type { CellState, MatchState, SeatId } from '@rollisle/engine';
import { BOTS_CONFIG } from './config.ts';
import { createEasyBot } from './easy.ts';
import { inputFor, own, started } from './helpers.test-util.ts';
import { EASY_TABLE_CELLS } from './sim/gate.ts';
import type { Table } from './types.ts';

// Spec §25 З195, D455 (code audit r4 M2). Board: A = 1, 3, 4 (70); B = 9, 10, 11 (110). Seat 0 is the easy bot to move,
// seat 1 a bot, seat 2 a person.

const solo: Table = { humans: [2 as SeatId], newcomers: [] };
const preRoll = { kind: 'turn', phase: 'preRoll' } as const;

const cash = (s: MatchState, seat: number, v: number): MatchState => ({
  ...s,
  seats: s.seats.map((x) => (x.seat === seat ? { ...x, cash: v } : x)),
});
const level = (s: MatchState, cells: number[], l: CellState['level']): MatchState => ({
  ...s,
  cells: s.cells.map((x) => (cells.includes(x.index) ? { ...x, level: l } : x)),
});
const decide = (s: MatchState, table: Table = solo) =>
  createEasyBot().decide(inputFor(s, 0, preRoll, (v) => v, table));

describe('the easy bot builds the first level (spec §25 З195)', () => {
  const group = own(started(3), 0, [1, 3, 4]);

  it('builds a level on a full group while the reserve stays', () => {
    expect(decide(group)).toMatchObject({ type: 'BUILD' });
  });

  it('no further than the first level', () => {
    expect(decide(level(group, [1, 3, 4], 1)).type).toBe('ROLL');
  });

  it('keeps its reserve', () => {
    expect(decide(cash(group, 0, BOTS_CONFIG.easy.reserve + 10)).type).toBe('ROLL');
  });

  it('not in «Перша гра», nor with a newcomer at the table (З5)', () => {
    const newcomer: Table = { humans: [2 as SeatId], newcomers: [2 as SeatId] };
    expect(decide(group, { ...newcomer, firstGame: true }).type).toBe('ROLL');
    expect(decide(group, newcomer).type).toBe('ROLL');
  });
});

describe('the easy bot buys the last piece of a group from a bot (spec §25 З195)', () => {
  it('offers the bot 1.45× the value of the piece', () => {
    const s = own(own(started(3), 0, [9, 10]), 1, [11]);
    expect(decide(s)).toEqual({
      type: 'TRADE_OFFER',
      to: 1,
      give: { cash: 160, cells: [], jailPass: 0 },
      get: { cash: 0, cells: [11], jailPass: 0 },
    });
  });

  it('never to a person, and not below its reserve', () => {
    const fromPerson = own(own(started(3), 0, [9, 10]), 2, [11]);
    expect(decide(fromPerson).type).toBe('ROLL');
    const poor = cash(
      own(own(started(3), 0, [9, 10]), 1, [11]),
      0,
      160 + BOTS_CONFIG.easy.reserve - 1,
    );
    expect(decide(poor).type).toBe('ROLL');
  });

  it('exactly at the reserve still offers', () => {
    const edge = cash(own(own(started(3), 0, [9, 10]), 1, [11]), 0, 160 + BOTS_CONFIG.easy.reserve);
    expect(decide(edge).type).toBe('TRADE_OFFER');
  });

  it('not in «Перша гра», nor with a newcomer at the table (З5)', () => {
    const s = own(own(started(3), 0, [9, 10]), 1, [11]);
    const newcomer: Table = { humans: [2 as SeatId], newcomers: [2 as SeatId] };
    expect(decide(s, { ...newcomer, firstGame: true }).type).toBe('ROLL');
    expect(decide(s, newcomer).type).toBe('ROLL');
  });

  it('once per piece in a round', () => {
    const s = own(own(started(3), 0, [9, 10]), 1, [11]);
    const bot = createEasyBot();
    expect(bot.decide(inputFor(s, 0, preRoll, (v) => v, solo)).type).toBe('TRADE_OFFER');
    expect(bot.decide(inputFor(s, 0, preRoll, (v) => v, solo)).type).toBe('ROLL');
  });
});

describe('the easy bot neither builds nor buys in the last round (spec §25 З195)', () => {
  it('rolls instead', () => {
    const last = (s: MatchState): MatchState => ({ ...s, lastRound: true });
    expect(decide(last(own(started(3), 0, [1, 3, 4]))).type).toBe('ROLL');
    expect(decide(last(own(own(started(3), 0, [9, 10]), 1, [11]))).type).toBe('ROLL');
  });
});

describe('#98 gate: no buildings at tables of easy bots (spec §25 З195)', () => {
  it('has the cells with their bands', () => {
    expect(EASY_TABLE_CELLS.map((c) => [c.id, c.players, c.bots, c.measure, c.band])).toEqual([
      ['C4', 4, 'easy', 'noBuild', [0, 15]],
      ['D4', 4, 'easy', 'noBuild', [0, 15]],
      ['D5', 5, 'easy', 'noBuild', [0, 15]],
      ['W4', 4, 'easy', 'focus', null],
    ]);
  });
});
