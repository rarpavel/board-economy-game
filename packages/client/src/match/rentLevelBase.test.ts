/**
 * Clarity check r3: «рівень 1: рента ×5 від бази» could not be checked, because the base was nowhere on the toast.
 * The level reason names the base, so «база 9 ×5 · подія ×0,75» adds up to the rent.
 */
import { describe, expect, it } from 'vitest';
import { createRulesetConfig } from '@rollisle/engine';
import type { Config, State } from '../board/model.ts';
import type { GameEvent } from '../events/eventQueue.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { groupCells, groupOf } from './manage.ts';
import { moneyNote } from './moneyNote.ts';
import { cellRent, rentParts } from './why.ts';

const config = createRulesetConfig(40, 4) as unknown as Config;
const cell = config.board.findIndex((d) => d.kind === 'property');
const group = groupOf(config, cell);
const mates = group === null ? [] : groupCells(config, group);
const base = config.groups[group ?? 'A']?.baseRent ?? 0;
const mult = config.levelRentMultipliers[0] ?? 1;

const s = {
  seats: [
    { seat: 0, cash: 500, role: null },
    { seat: 1, cash: 500, role: null },
  ],
  cells: config.board.map((_, index) => ({
    index,
    owner: mates.includes(index) ? 0 : null,
    level: index === cell ? 1 : 0,
    mortgage: null,
  })),
  globalEvent: null,
} as unknown as State;

const rent = { type: 'MONEY', payload: { from: 1, to: 0, amount: 0, cause: 'rent' } };

describe('rent toast names the base of a level', () => {
  it('the level part carries the group base rent', () => {
    expect(rentParts(s, config, cell)).toEqual([{ kind: 'level', level: 1, mult, base }]);
    expect(cellRent(s, config, cell)).toBe(base * mult);
  });

  it.each(['uk', 'en'] as const)('%s toast shows base and multiplier', (locale) => {
    const e = {
      ...rent,
      payload: { ...rent.payload, amount: base * mult },
    } as unknown as GameEvent;
    const text = moneyNote(e, {
      me: 0,
      t: createTranslator(locale),
      locale,
      name: (x) => `Bot ${x + 1}`,
      cellName: () => 'Cell',
      at: () => cell,
      rentWhy: (c) => rentParts(s, config, c),
    });
    const word = locale === 'uk' ? 'база' : 'base';
    expect(text).toContain(`${word} ${base} ×${mult}`);
  });
});
