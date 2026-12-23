/**
 * Clarity audit r1 M5: «60» was taken while the board showed 16 nearby; scenario audit r1 group 5 H5: «рента 9» stood
 * beside «база 12». The rent toast and the cell card say what makes the rent.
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
const t = createTranslator('uk');
const cell = config.board.findIndex((d) => d.kind === 'property');
const group = groupOf(config, cell);
const mates = group === null ? [] : groupCells(config, group);

function state(over: { owned: readonly number[]; level?: number; mod?: unknown }): State {
  return {
    seats: [
      { seat: 0, cash: 500, role: null },
      { seat: 1, cash: 500, role: null },
    ],
    cells: config.board.map((_, index) => ({
      index,
      owner: over.owned.includes(index) ? 0 : null,
      level: index === cell ? (over.level ?? 0) : 0,
      mortgage: null,
    })),
    globalEvent: over.mod === undefined ? null : { mod: over.mod },
  } as unknown as State;
}

describe('rent parts', () => {
  it('a plain base rent has none', () => {
    expect(rentParts(state({ owned: [cell] }), config, cell)).toEqual([]);
  });

  it('the full group doubles', () => {
    expect(rentParts(state({ owned: mates }), config, cell)).toEqual([
      { kind: 'group', mult: config.groupRentMultiplier },
    ]);
  });

  it('a round event shows its multiplier and matches cellRent', () => {
    const s = state({ owned: [cell], mod: { kind: 'propertyRentMult', multBp: 7500 } });
    expect(rentParts(s, config, cell)).toEqual([{ kind: 'event', multBp: 7500 }]);
    expect(cellRent(s, config, cell)).toBe(
      Math.ceil(((config.groups[group ?? 'A']?.baseRent ?? 0) * 7500) / 10000),
    );
  });

  it('the toast carries the reason', () => {
    const e = {
      type: 'MONEY',
      payload: { from: 1, to: 0, amount: 32, cause: 'rent' },
    } as unknown as GameEvent;
    const s = state({ owned: mates });
    const text = moneyNote(e, {
      me: 1,
      t,
      locale: 'uk',
      name: (x) => `Бот ${x + 1}`,
      cellName: () => 'Дубова артіль',
      at: () => cell,
      rentWhy: (c) => rentParts(s, config, c),
    });
    expect(text).toBe(
      `Рента → Бот 1: 32 за «Дубова артіль» (уся група ×${config.groupRentMultiplier})`,
    );
  });
});
