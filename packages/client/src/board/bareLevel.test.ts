/** Round-2 audit, island-3 H1: the first upgrade changes the island. */
import { Sprite, Texture } from 'pixi.js';
import { createRulesetConfig } from '@rollisle/engine';
import { SkinManifest } from '@rollisle/skins';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { colorNumber } from '../design/tokens.ts';
import { DioramaLayer, PLOT_BARE_TINT } from './diorama.ts';
import type { Config } from './model.ts';

const skin = SkinManifest.parse(
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL('../../../skins/packs/ua/1.1.0/manifest.json', import.meta.url)),
      'utf8',
    ),
  ) as unknown,
);
const config = createRulesetConfig(40, 4) as unknown as Config;
const property = config.board.findIndex((c) => c.kind === 'property');
const infra = config.board.findIndex((c) => c.kind === 'infra');

function layer(): DioramaLayer {
  const tex = new Map<string, Texture>();
  return new DioramaLayer(
    config,
    skin,
    (i) => ({ x: i * 10, y: i % 7 }),
    (id) => {
      let t = tex.get(id);
      if (t === undefined) {
        t = new Texture();
        tex.set(id, t);
      }
      return t;
    },
  );
}

const plotOf = (d: DioramaLayer, cell: number): Sprite => {
  const label = skin.cells[String(cell)]?.a11y ?? '';
  return d.world.children.find((c) => c instanceof Sprite && c.label === label) as Sprite;
};

describe('bare plot (island-3 H1)', () => {
  it('tints a property plot with the sand at level 0 and shows it in full colour once built', () => {
    const d = layer();
    const plot = plotOf(d, property);
    const sand = colorNumber(PLOT_BARE_TINT);
    expect(plot.tint).toBe(sand);
    const levels = config.board.map(() => 0 as 0 | 1 | 2 | 3);
    levels[property] = 1;
    d.setLevels(levels);
    expect(plot.tint).toBe(0xffffff);
    levels[property] = 0;
    d.setLevels(levels);
    expect(plot.tint).toBe(sand);
  });

  it('leaves infrastructure in full colour (it has no levels)', () => {
    expect(plotOf(layer(), infra).tint).toBe(0xffffff);
  });
});
