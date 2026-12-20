import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Graphics, Texture } from 'pixi.js';
import { createRulesetConfig } from '@rollisle/engine';
import { SkinManifest } from '@rollisle/skins';
import { describe, expect, it } from 'vitest';
import {
  buildingAsset,
  BUILDING_WIDTH,
  DioramaLayer,
  firstOpaqueRow,
  levelChangeFrame,
  starY,
} from './diorama.ts';
import type { Config } from './model.ts';

const packJson: unknown = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../../skins/packs/ua/0.1.0/manifest.json', import.meta.url)),
    'utf8',
  ),
);
const skin = SkinManifest.parse(packJson);
const config = createRulesetConfig(40, 4) as unknown as Config;
const propertyCell = config.board.findIndex((c) => c.kind === 'property');

function levelsWith(level: 0 | 1 | 2 | 3): (0 | 1 | 2 | 3)[] {
  return config.board.map((_, i) => (i === propertyCell ? level : 0));
}

function layer(): DioramaLayer {
  const tex = new Map<string, Texture>();
  const texture = (id: string): Texture => {
    let t = tex.get(id);
    if (t === undefined) {
      t = new Texture();
      tex.set(id, t);
    }
    return t;
  };
  return new DioramaLayer(config, skin, (i) => ({ x: i * 10, y: i % 7 }), texture);
}

describe('diorama (#79)', () => {
  it('picks the plot at level 0, upgrade stages 1–3, one asset for infrastructure, none for corners', () => {
    const cell = skin.cells[String(propertyCell)];
    expect(buildingAsset('property', cell, 0)).toBe(cell?.asset);
    expect(buildingAsset('property', cell, 3)).toBe(cell?.upgradeAssets?.[2]);
    expect(buildingAsset('infra', cell, 2)).toBe(cell?.asset);
    expect(buildingAsset('start', cell, 0)).toBeNull();
  });

  it('a level change shrinks the old building, then grows the new one to full size', () => {
    expect(levelChangeFrame(1, 2, 0)).toEqual({ level: 1, scale: 1 });
    expect(levelChangeFrame(1, 2, 0.5).level).toBe(2);
    expect(levelChangeFrame(1, 2, 0.5).scale).toBeCloseTo(0.6);
    expect(levelChangeFrame(1, 2, 1)).toEqual({ level: 2, scale: 1 });
    expect(levelChangeFrame(3, 2, 0.25).level).toBe(3);
  });

  it('is busy only while a change plays; the star shows on level 3 once grown', () => {
    const d = layer();
    expect(d.busy).toBe(false);
    d.setLevels(levelsWith(3));
    d.change(propertyCell, 2, 3, 600);
    expect(d.busy).toBe(true);
    d.step(300);
    expect(d.busy).toBe(true);
    d.step(300);
    expect(d.busy).toBe(false);
    const stars = (): unknown[] =>
      d.world.children.filter((c) => c instanceof Graphics && c.visible);
    expect(stars()).toHaveLength(1);
    d.setLevels(levelsWith(0));
    d.change(propertyCell, 1, 0, 0);
    expect(d.busy).toBe(false);
    expect(stars()).toEqual([]);
  });

  it('plays from the event level even when the state already has the new one, then lands on the state', () => {
    const d = layer();
    d.setLevels(levelsWith(2));
    d.change(propertyCell, 1, 2, 600);
    expect(d.busy).toBe(true);
    d.setLevels(levelsWith(3));
    d.step(600);
    expect(d.busy).toBe(false);
    expect(d.world.children.filter((c) => c instanceof Graphics && c.visible)).toHaveLength(1);
  });

  it('sorts buildings by y and scales them to the building width', () => {
    const d = layer();
    expect(d.world.sortableChildren).toBe(true);
    const sprite = d.world.children[0];
    expect(sprite?.zIndex).toBeTypeOf('number');
    expect(BUILDING_WIDTH).toBeGreaterThan(0);
  });

  it('finds the first row with an opaque pixel, ignoring soft edges', () => {
    const w = 3;
    const h = 4;
    const data = new Uint8ClampedArray(w * h * 4);
    expect(firstOpaqueRow(data, w, h)).toBeNull();
    data[(1 * w + 2) * 4 + 3] = 8; // soft edge on row 1
    data[(2 * w + 1) * 4 + 3] = 255; // the roof on row 2
    expect(firstOpaqueRow(data, w, h)).toBe(2);
  });

  it('puts the star just above the roof of the shown building (island Q2)', () => {
    // ua-a-l3 at 72 board px: 384 px texture, roof on row 173, anchor at 0.85, so the roof is 28.7 px above the cell.
    const scale = BUILDING_WIDTH / 384;
    const y = starY(100, 384, scale, 173 / 384);
    expect(100 - y).toBeGreaterThan(28);
    expect(100 - y).toBeLessThan(40);
    // A lower roof brings the star lower.
    expect(starY(100, 384, scale, 210 / 384)).toBeGreaterThan(y);
    // Unreadable pixels: the texture's top edge, never higher.
    expect(starY(100, 384, scale, null)).toBeCloseTo(100 - 0.85 * 72 - 6);
  });

  it('places the star on the cell, not at a fixed height above it', () => {
    const d = layer();
    d.setLevels(levelsWith(3));
    const star = d.world.children.find((c) => c instanceof Graphics && c.visible);
    const sprite = d.world.children.find(
      (c) => !(c instanceof Graphics) && c.label === skin.cells[String(propertyCell)]?.a11y,
    );
    expect(star?.x).toBe(sprite?.x);
    expect(star?.y).toBeLessThan(sprite?.y ?? 0);
  });

  it('board/ animates only on the shared ticker: no setInterval or setTimeout', () => {
    const dir = fileURLToPath(new URL('.', import.meta.url));
    for (const f of readdirSync(dir).filter((n) => /\.tsx?$/.test(n) && !n.includes('.test.'))) {
      const src = readFileSync(`${dir}${f}`, 'utf8');
      expect(src, f).not.toMatch(/\bset(Interval|Timeout)\s*\(/);
    }
  });
});
