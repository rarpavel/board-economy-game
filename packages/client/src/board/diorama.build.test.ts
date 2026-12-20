import { Graphics, Sprite, Texture } from 'pixi.js';
import { createRulesetConfig } from '@rollisle/engine';
import { SkinManifest } from '@rollisle/skins';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BUILD_GROW_END, BUILD_SQUAT_END, GROW_FROM_Y, SQUAT_SCALE_Y } from '../motion/timing.ts';
import { buildFrame, DioramaLayer } from './diorama.ts';
import type { Config } from './model.ts';

const skin = SkinManifest.parse(
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL('../../../skins/packs/ua/0.1.0/manifest.json', import.meta.url)),
      'utf8',
    ),
  ) as unknown,
);
const config = createRulesetConfig(40, 4) as unknown as Config;
const cell = config.board.findIndex((c) => c.kind === 'property');
const a11y = skin.cells[String(cell)]?.a11y ?? '';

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

const sprites = (d: DioramaLayer): { plot: Sprite; stage: Sprite } => {
  const plot = d.world.children.find((c) => c instanceof Sprite && c.label === a11y) as Sprite;
  const stage = d.world.children.find(
    (c) => c instanceof Sprite && c.label === `${a11y} · stage`,
  ) as Sprite;
  return { plot, stage };
};

describe('building growth (island plan I-M3, audit 3 H1)', () => {
  it('squats the old stage, grows the new one past full height, then settles', () => {
    expect(buildFrame(1, 2, 0)).toEqual({ level: 1, scaleY: 1, star: 0 });
    expect(buildFrame(1, 2, BUILD_SQUAT_END - 1e-9).scaleY).toBeCloseTo(SQUAT_SCALE_Y);
    const start = buildFrame(1, 2, BUILD_SQUAT_END);
    expect(start.level).toBe(2);
    expect(start.scaleY).toBeCloseTo(GROW_FROM_Y);
    const peak = Math.max(...[0.4, 0.5, 0.6, 0.7].map((t) => buildFrame(1, 2, t).scaleY));
    expect(peak).toBeGreaterThan(1.05);
    expect(buildFrame(1, 2, BUILD_GROW_END).scaleY).toBeCloseTo(1);
    expect(buildFrame(1, 2, 1)).toEqual({ level: 2, scaleY: 1, star: 0 });
  });

  it('pops the third stage star in last', () => {
    expect(buildFrame(2, 3, BUILD_GROW_END - 0.01).star).toBe(0);
    expect(buildFrame(2, 3, BUILD_GROW_END + 0.1).star).toBeGreaterThan(0);
    expect(buildFrame(2, 3, 1).star).toBe(1);
  });

  it('keeps the plot under every stage at full size; level 0 shows the plot alone', () => {
    const d = layer();
    const { plot, stage } = sprites(d);
    const full = plot.scale.y;
    d.setLevels(config.board.map((_, i) => (i === cell ? 0 : 0)));
    expect(plot.visible).toBe(true);
    expect(stage.visible).toBe(false);
    d.setLevels(config.board.map((_, i) => (i === cell ? 1 : 0)));
    d.change(cell, 0, 1, 600);
    for (let t = 0; t < 600; t += 50) {
      d.step(50);
      expect(plot.scale.y).toBe(full);
      expect(plot.visible).toBe(true);
    }
    expect(d.busy).toBe(false);
    expect(stage.visible).toBe(true);
    expect(stage.scale.y).toBe(stage.scale.x);
  });

  it('grows by height only: the stage keeps its width while it squats and grows', () => {
    const d = layer();
    const { stage } = sprites(d);
    d.setLevels(config.board.map((_, i) => (i === cell ? 2 : 0)));
    const width = stage.scale.x;
    d.change(cell, 1, 2, 600);
    d.step(60);
    expect(stage.scale.x).toBe(width);
    expect(stage.scale.y).toBeLessThan(width);
    d.step(540);
    expect(stage.scale.y).toBe(width);
    expect(d.world.children.filter((c) => c instanceof Graphics && c.visible)).toEqual([]);
  });
});
