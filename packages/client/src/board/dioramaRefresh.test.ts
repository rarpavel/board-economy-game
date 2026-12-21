/** Re-audit r2 i4 M6: the pack's other files arrive after the first frame; the same layer takes their textures. */
import { Sprite, Texture } from 'pixi.js';
import { createRulesetConfig } from '@rollisle/engine';
import { SkinManifest } from '@rollisle/skins';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DioramaLayer } from './diorama.ts';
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

describe('DioramaLayer.refreshTextures', () => {
  it('shows the plots and stages that had no texture yet, at the levels already set', () => {
    const tex = new Map<string, Texture>();
    let loaded = false;
    const d = new DioramaLayer(
      config,
      skin,
      (i) => ({ x: i * 10, y: i % 7 }),
      (id) => {
        if (!loaded) return undefined;
        let t = tex.get(id);
        if (t === undefined) {
          t = new Texture();
          tex.set(id, t);
        }
        return t;
      },
    );
    const label = skin.cells[String(property)]?.a11y ?? '';
    const plot = d.world.children.find((c) => c instanceof Sprite && c.label === label) as Sprite;
    const stage = d.world.children.find(
      (c) => c instanceof Sprite && c.label === `${label} · stage`,
    ) as Sprite;
    const levels = config.board.map(() => 0 as 0 | 1 | 2 | 3);
    levels[property] = 2;
    d.setLevels(levels);
    expect(plot.visible).toBe(false);
    expect(stage.visible).toBe(false);

    loaded = true;
    d.refreshTextures();
    expect(plot.visible).toBe(true);
    expect(stage.visible).toBe(true);
    expect(d.world.children).toContain(plot);
  });
});
