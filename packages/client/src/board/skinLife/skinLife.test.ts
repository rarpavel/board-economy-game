// @vitest-environment jsdom
/** Spec §25 З610: a skin's own life moves only its own things, never past the board, and leaves the board as it was. */
import { COSMETICS } from '@rollisle/skins';
import { Container, Sprite, Texture, TextureSource } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { boardIsland } from '../boardView.ts';
import { inside } from '../life.ts';
import { dragonAt, fireflyHomes } from './fantasy.ts';
import { hasSkinLife, loadSkinLife } from './index.ts';
import { Rare, type SkinStage } from './kit.ts';
import { meteorPaths, planetAt } from './space.ts';

/** Skins with their own life; a new one joins the checks below with its id. */
const SKINS = ['fantasy', 'space', 'steam', 'reef'] as const;
const W = 600;
const H = 390;

function stage(): SkinStage {
  const picture = new Texture({ source: new TextureSource({ width: 520, height: 400 }) });
  const centre = new Sprite(picture);
  centre.anchor.set(0.5, 0.75);
  centre.scale.set(0.3);
  centre.position.set(300, 220);
  const ornaments = [40, 540].map((x) => {
    const s = new Sprite(picture);
    s.position.set(x, 40);
    return s;
  });
  return {
    layer: new Container(),
    geo: boardIsland(W, H),
    width: W,
    height: H,
    centre,
    ornaments,
    cssPerPx: () => 0.6,
    rare: (_, gaps, lengthMs) => new Rare(gaps, lengthMs),
  };
}

describe('registry', () => {
  it('names real skins only; the base boards have no life of their own', async () => {
    for (const id of SKINS) {
      expect(hasSkinLife(id)).toBe(true);
      expect(COSMETICS.some((c) => c.id === `skin.${id}`)).toBe(true);
      expect(await loadSkinLife(id)).toBeTypeOf('function');
    }
    for (const id of ['ua', 'island', 'toString']) {
      expect(hasSkinLife(id)).toBe(false);
      expect(await loadSkinLife(id)).toBeNull();
    }
  });
});

for (const id of SKINS)
  describe(`life of ${id}`, () => {
    it('draws nothing anew while it runs, and rests with the board as the pack drew it', async () => {
      const s = stage();
      const homes = s.ornaments.map((o) => [o.x, o.y]);
      const life = (await loadSkinLife(id))?.(s);
      const count = (c: Container): number =>
        1 + c.children.reduce((n, k) => n + count(k as Container), 0);
      const made = count(s.layer);
      expect(made).toBeLessThan(60);
      for (let t = 0; t < 90_000; t += 33) {
        life?.step(33, true);
        for (const c of s.layer.children) {
          if (!c.visible || c.alpha === 0) continue;
          expect(Number.isFinite(c.x) && Number.isFinite(c.y)).toBe(true);
          expect(c.y).toBeGreaterThan(-H * 0.2);
          expect(c.y).toBeLessThan(H * 1.2);
        }
      }
      expect(count(s.layer)).toBe(made);
      life?.rest();
      expect(s.centre?.visible).toBe(true);
      expect(s.ornaments.map((o) => [o.x, o.y])).toEqual(homes);
      // And goes on after a rest (a closed window).
      life?.step(33, true);
      expect(count(s.layer)).toBe(made);
    });

    it('lives without a centre piece too (a pack file that did not load)', async () => {
      const life = (await loadSkinLife(id))?.({ ...stage(), centre: null, ornaments: [] });
      expect(() => {
        for (let t = 0; t < 40_000; t += 100) life?.step(100, true);
        life?.rest();
      }).not.toThrow();
    });
  });

describe('Rare', () => {
  it('waits its gaps, begins only on a still board and, once begun, plays to its end', () => {
    const r = new Rare([1000, 3000], 500);
    expect(r.step(900, true)).toBeNull();
    // Due, but a token is on its way.
    expect(r.step(900, false)).toBeNull();
    expect(r.step(10, true)).toBe(0);
    expect(r.step(250, false)).toBe(0.5);
    expect(r.step(250, true)).toBeNull();
    expect(r.past).toBe(1);
    expect(r.step(2900, true)).toBeNull();
    expect(r.step(100, true)).toBe(0);
    // Cut short: the wait starts again. Stopped while it waits: the wait goes on.
    r.stop();
    expect(r.step(2900, true)).toBeNull();
    r.stop();
    expect(r.step(100, true)).toBe(0);
  });
});

describe('«Мерехтливий острів»', () => {
  it('the dragon breathes and lifts its head, the grass under it stays', () => {
    expect(dragonAt(388, 232, 1, 0, 0).y).toBeLessThan(-10);
    expect(dragonAt(388, 232, 0, 0, 0).y).toBeCloseTo(0);
    expect(dragonAt(246, 272, 0, 1, 0).y).toBeLessThan(-8);
    for (const x of [0, 260, 519]) expect(dragonAt(x, 360, 1, 1, 500)).toEqual({ x: 0, y: 0 });
    // The tall crystal stands almost still beside the flank.
    expect(Math.hypot(...Object.values(dragonAt(262, 100, 1, 0, 0)))).toBeLessThan(1);
  });

  it('fireflies keep to the island', () => {
    const geo = boardIsland(W, H);
    const xs = geo.shore.map((p) => p.x);
    const ys = geo.shore.map((p) => p.y);
    for (const p of fireflyHomes(geo)) {
      expect(p.x).toBeGreaterThan(Math.min(...xs));
      expect(p.x).toBeLessThan(Math.max(...xs));
      expect(p.y).toBeGreaterThan(Math.min(...ys));
      expect(p.y).toBeLessThan(Math.max(...ys));
    }
  });
});

describe('«Далека колонія»', () => {
  it('the planet floats whole and the greenhouse under it stands', () => {
    const [a, b] = [planetAt(200, 93, 3000), planetAt(320, 93, 3000)];
    expect((a.y + b.y) / 2).toBeCloseTo(-9);
    for (const t of [500, 3000, 7000]) expect(planetAt(260, 200, t)).toEqual({ x: 0, y: 0 });
  });

  it('meteors fall in the sky only, on a wide and on a tall canvas', () => {
    for (const [w, h] of [
      [600, 390],
      [390, 560],
    ] as const) {
      const land = boardIsland(w, h).shoal[0] ?? [];
      const paths = meteorPaths(land, w, h);
      expect(paths.length).toBeGreaterThan(1);
      for (const { from, to } of paths)
        for (let k = 0; k <= 20; k++)
          expect(
            inside(land, {
              x: from.x + ((to.x - from.x) * k) / 20,
              y: from.y + ((to.y - from.y) * k) / 20,
            }),
          ).toBe(false);
    }
  });
});
