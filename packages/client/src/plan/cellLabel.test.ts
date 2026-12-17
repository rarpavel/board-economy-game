import { describe, expect, it } from 'vitest';
import { CELL_A11Y_EN, CELL_A11Y_UK, cellA11yLabel } from './cellLabel.ts';

// Every example from docs/product/texts-v1.md §7.
describe('cellA11yLabel (texts-v1 §7)', () => {
  it('infrastructure owned by another player with people on it', () => {
    const cell = {
      index: 12,
      kind: 'infra',
      ownership: { status: 'owned', nick: 'Гліб', mortgaged: false },
      rent: 60,
    } as const;
    expect(
      cellA11yLabel({ ...cell, name: 'Морський порт', here: ['ти', 'Оля'] }, CELL_A11Y_UK),
    ).toBe('12. Морський порт, інфраструктура, власник Гліб, рента 60; тут: ти, Оля');
    expect(
      cellA11yLabel(
        {
          ...cell,
          name: 'Seaport',
          ownership: { status: 'owned', nick: 'Hlib', mortgaged: false },
          here: ['you', 'Olya'],
        },
        CELL_A11Y_EN,
      ),
    ).toBe('12. Seaport, infrastructure, owned by Hlib, rent 60; here: you, Olya');
  });

  it('property with a level', () => {
    expect(
      cellA11yLabel(
        {
          index: 14,
          name: 'Поліський льон',
          kind: 'property',
          groupName: 'Полісся',
          ownership: { status: 'owned', nick: 'Оля', mortgaged: false },
          level: { n: 2, stageName: 'Розквіт' },
          rent: 144,
          here: [],
        },
        CELL_A11Y_UK,
      ),
    ).toBe('14. Поліський льон, група Полісся, власник Оля, рівень 2: Розквіт, рента 144');
    expect(
      cellA11yLabel(
        {
          index: 14,
          name: 'Polissia Linen',
          kind: 'property',
          groupName: 'Polissia',
          ownership: { status: 'owned', nick: 'Olya', mortgaged: false },
          level: { n: 2, stageName: 'In Bloom' },
          rent: 144,
          here: [],
        },
        CELL_A11Y_EN,
      ),
    ).toBe('14. Polissia Linen, Polissia set, owned by Olya, level 2: In Bloom, rent 144');
  });

  it('unowned property has no rent and no trailing comma', () => {
    const cell = {
      index: 14,
      kind: 'property',
      ownership: { status: 'unowned' },
      rent: 10,
      here: [],
    } as const;
    expect(
      cellA11yLabel({ ...cell, name: 'Склодувня', groupName: 'Ремісничий квартал' }, CELL_A11Y_UK),
    ).toBe('14. Склодувня, група Ремісничий квартал, вільно');
    expect(
      cellA11yLabel({ ...cell, name: 'Glassblowers', groupName: 'Craft Quarter' }, CELL_A11Y_EN),
    ).toBe('14. Glassblowers, Craft Quarter set, unowned');
  });

  it('mortgaged property reads the mortgage and no rent', () => {
    expect(
      cellA11yLabel(
        {
          index: 9,
          name: 'Кав\u2019ярня «Під брамою»',
          kind: 'property',
          groupName: 'Галичина',
          ownership: { status: 'owned', nick: 'Оля', mortgaged: true },
          rent: 20,
          here: [],
        },
        CELL_A11Y_UK,
      ),
    ).toBe('9. Кав\u2019ярня «Під брамою», група Галичина, застава, власник Оля');
  });

  it('special cells', () => {
    expect(
      cellA11yLabel({ index: 2, name: 'Чутки з базару', kind: 'event', here: [] }, CELL_A11Y_UK),
    ).toBe('2. Чутки з базару, картка події');
    expect(
      cellA11yLabel({ index: 2, name: 'Market Rumours', kind: 'event', here: [] }, CELL_A11Y_EN),
    ).toBe('2. Market Rumours, event card');
    expect(
      cellA11yLabel(
        { index: 0, name: 'Роздоріжжя', kind: 'start', startAmount: 240, here: [] },
        CELL_A11Y_UK,
      ),
    ).toBe('0. Роздоріжжя, старт, +240 за прохід');
    expect(
      cellA11yLabel(
        { index: 8, name: 'Карантин документів', kind: 'jail', here: ['Оля'] },
        CELL_A11Y_UK,
      ),
    ).toBe('8. Карантин документів, затримка; тут: Оля');
    expect(
      cellA11yLabel(
        {
          index: 24,
          name: 'Виклик до податкової',
          kind: 'goToJail',
          jailTerm: 'Карантин документів',
          here: [],
        },
        CELL_A11Y_UK,
      ),
    ).toBe('24. Виклик до податкової, відправка: Карантин документів');
    expect(
      cellA11yLabel({ index: 16, name: 'Ярмарок', kind: 'fair', here: [] }, CELL_A11Y_UK),
    ).toBe('16. Ярмарок, рівень зі знижкою');
    expect(cellA11yLabel({ index: 16, name: 'Fair', kind: 'fair', here: [] }, CELL_A11Y_EN)).toBe(
      '16. Fair, discounted level',
    );
  });
});
