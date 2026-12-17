/**
 * #92 part c: the buy card model (M04s) from the rules config and the skin pack.
 */
import { describe, expect, it } from 'vitest';
import { createRulesetConfig } from '@rollisle/engine';
import type { SkinManifest } from '@rollisle/skins';
import type { Config } from '../board/model.ts';
import { buyCardModel } from './buyCard.ts';

const config = createRulesetConfig(60, 4) as unknown as Config;
const propertyCell = config.board.findIndex((d) => d.kind === 'property' && d.group === 'D');
const infraCell = config.board.findIndex((d) => d.kind === 'infra');

const skin = {
  cells: Object.fromEntries(config.board.map((_, i) => [String(i), { name: `Клітинка ${i}` }])),
  groups: {
    A: { name: 'A' },
    B: { name: 'B' },
    C: { name: 'C' },
    D: { name: 'Слобожанщина' },
    E: { name: 'E' },
    F: { name: 'F' },
  },
  stageNames: ['Оновлення', 'Розквіт', 'Перлина острова'],
  locales: { en: { [`cell.${propertyCell}`]: 'Steel Plough', 'stage.3': 'Island Gem' } },
} as unknown as SkinManifest;

describe('buyCardModel', () => {
  it('a property: price, level price, base rent and rents at levels 1–3 (×5, ×12, ×24)', () => {
    const m = buyCardModel(config, propertyCell, skin, 'uk');
    expect(m).toMatchObject({
      group: 'D',
      groupName: 'Слобожанщина',
      name: `Клітинка ${propertyCell}`,
      price: 190,
      levelPrice: 120,
      rents: [16, 80, 192, 384],
      stageNames: ['Оновлення', 'Розквіт', 'Перлина острова'],
    });
  });

  it('English names come from the pack’s locale table, the rest falls back to the UK text', () => {
    const m = buyCardModel(config, propertyCell, skin, 'en');
    expect(m?.name).toBe('Steel Plough');
    expect(m?.stageNames).toEqual(['Оновлення', 'Розквіт', 'Island Gem']);
  });

  it('infrastructure: no group and no levels, rent by how many the owner holds', () => {
    expect(buyCardModel(config, infraCell, skin, 'uk')).toMatchObject({
      group: null,
      levelPrice: null,
      price: 180,
      rents: [30, 60, 100, 160],
      stageNames: null,
    });
  });

  it('without a pack the names are null (the card shows the cell number); other cells have no card', () => {
    expect(buyCardModel(config, propertyCell, null, 'uk')).toMatchObject({
      name: null,
      groupName: null,
      stageNames: null,
    });
    expect(buyCardModel(config, 0, skin, 'uk')).toBeNull();
  });
});
