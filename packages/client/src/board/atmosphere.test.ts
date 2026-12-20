/** Island plan I-V2: deeper water with a shoal, light from the left, land a little more saturated. */
import { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { colorNumber } from '../design/tokens.ts';
import { hexNumber } from '../skin/palette.ts';
import {
  clayEdge,
  cssHex,
  drawCliff,
  drawVignette,
  drawWater,
  faceLight,
  LAND_SATURATION,
  luminance,
  saturate,
  shade,
  VIGNETTE_FADE,
  waterTones,
} from './atmosphere.ts';
import { boardIsland } from './boardView.ts';

/** HSL saturation of a colour, 0..1. */
function saturation(c: number): number {
  const [r, g, b] = [(c >> 16) & 255, (c >> 8) & 255, c & 255].map((v) => v / 255) as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  return max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
}

const TOKEN_WATER = colorNumber('island-water');
/** Open water of the island pack (`packages/skins/packs/island`). */
const PACK_WATER = hexNumber('#5f9ea6');
const SAND = colorNumber('island-sand');

describe('island atmosphere (I-V2)', () => {
  it('saturates the land by 10–15 % without moving its lightness', () => {
    expect(LAND_SATURATION).toBeGreaterThanOrEqual(1.1);
    expect(LAND_SATURATION).toBeLessThanOrEqual(1.15);
    for (const token of ['island-sand', 'island-cliff', 'island-meadow', 'road']) {
      const c = colorNumber(token);
      const s = saturate(c, LAND_SATURATION);
      expect(saturation(s), token).toBeGreaterThan(saturation(c) * 1.05);
      expect(Math.abs(luminance(s) - luminance(c)), token).toBeLessThan(0.03);
    }
  });

  it('keeps grey grey and white white', () => {
    expect(saturate(0x808080, 1.5)).toBe(0x808080);
    expect(shade(0xffffff, 1.2)).toBe(0xffffff);
  });

  it('deepens the open water and lightens the shoal, for the token and a pack alike', () => {
    for (const water of [TOKEN_WATER, PACK_WATER]) {
      const t = waterTones(water, SAND, colorNumber('card'), colorNumber('ink'));
      expect(luminance(t.deep)).toBeLessThan(luminance(water) * 0.7);
      expect(t.steps).toHaveLength(4);
      // Each step towards the shore is lighter than the one outside it.
      const ramp = [t.deep, ...t.steps].map(luminance);
      for (let k = 1; k < ramp.length; k++) expect(ramp[k]).toBeGreaterThan(ramp[k - 1] as number);
    }
  });

  it('gives the token water and the pack water different open water (Z19)', () => {
    const ink = colorNumber('ink');
    const card = colorNumber('card');
    const a = waterTones(TOKEN_WATER, SAND, card, ink).deep;
    const b = waterTones(PACK_WATER, SAND, card, ink).deep;
    const d = Math.hypot(
      ((a >> 16) & 255) - ((b >> 16) & 255),
      ((a >> 8) & 255) - ((b >> 8) & 255),
      (a & 255) - (b & 255),
    );
    expect(d).toBeGreaterThan(30);
  });

  it('lights faces turned left and shades faces turned right', () => {
    expect(faceLight({ x: -1, y: 0 })).toBeGreaterThan(0.8);
    expect(faceLight({ x: 1, y: 0 })).toBeLessThan(0.2);
    expect(faceLight({ x: 0, y: 1 })).toBeGreaterThan(faceLight({ x: 1, y: 0 }));
  });

  it('writes CSS hex', () => {
    expect(cssHex(0x0a0b0c)).toBe('#0a0b0c');
  });

  for (const [w, h] of [
    [600, 500],
    [600, 390],
  ] as const) {
    it(`keeps the water inside the ${w}×${h} canvas, so the cached island does not grow`, () => {
      const geo = boardIsland(w, h);
      expect(geo.shoal).toHaveLength(4);
      const g = new Graphics();
      drawWater(g, geo, w, h, waterTones(TOKEN_WATER, SAND, 0xffffff, 0x000000));
      drawCliff(g, geo, 0xffffff, 0x000000);
      const b = g.getLocalBounds();
      expect(b.minX).toBeGreaterThanOrEqual(-1);
      expect(b.minY).toBeGreaterThanOrEqual(-1);
      expect(b.maxX).toBeLessThanOrEqual(w + 1);
      expect(b.maxY).toBeLessThanOrEqual(h + 1);
    });
  }
});

describe('vignette under the cards (I-V2)', () => {
  it('draws nothing when nothing covers the board', () => {
    const g = new Graphics();
    drawVignette(g, 600, 500, 0, 0);
    expect(g.getLocalBounds().width).toBe(0);
  });

  it('shades from a little above the card down to the bottom edge, inside the canvas', () => {
    const g = new Graphics();
    drawVignette(g, 600, 500, 120, 0);
    const b = g.getLocalBounds();
    expect(b.minY).toBeCloseTo(500 - 120 - VIGNETTE_FADE, 0);
    expect(b.maxY).toBeLessThanOrEqual(501);
    expect(b.minX).toBe(0);
    expect(b.maxX).toBe(600);
  });

  it('never reaches past the top for a card taller than the board', () => {
    const g = new Graphics();
    drawVignette(g, 600, 390, 900, 0);
    expect(g.getLocalBounds().minY).toBeGreaterThanOrEqual(0);
  });
});

describe('clay figures (I-V1)', () => {
  it('outlines a figure in a dark tone of its own colour, not black', () => {
    for (let p = 1; p <= 5; p++) {
      const c = colorNumber(`player-${p}`);
      const edge = clayEdge(c);
      expect(luminance(edge)).toBeLessThan(luminance(c) * 0.6);
      expect(edge).not.toBe(0);
      expect(saturation(edge)).toBeGreaterThan(0.2);
    }
  });
});
