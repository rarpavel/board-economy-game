import { describe, expect, it } from 'vitest';
import { DICE_FINAL_MS } from '../motion/timing.ts';
import { diceAnchor, IslandDice, tumbleFace } from './islandDice.ts';

const centre = { x: 300, y: 200 };
/** A plaza 120 px wide and 60 px tall around the centre. */
const plaza = Array.from({ length: 36 }, (_, i) => {
  const a = (i / 36) * Math.PI * 2;
  return { x: centre.x + Math.cos(a) * 60, y: centre.y + Math.sin(a) * 30 };
});

describe('dice on the island (island plan I-M4)', () => {
  it('land on the plaza on the roller’s side, inside its rim', () => {
    const right = diceAnchor(centre, plaza, { x: 560, y: 200 });
    expect(right.x).toBeGreaterThan(centre.x);
    expect(right.x - centre.x).toBeLessThan(60);
    expect(right.y).toBeCloseTo(centre.y);
    const below = diceAnchor(centre, plaza, { x: 300, y: 400 });
    expect(below.y - centre.y).toBeGreaterThan(0);
    expect(below.y - centre.y).toBeLessThan(30);
    expect(diceAnchor(centre, plaza, null)).toEqual(centre);
  });

  it('tumble through changing faces from the event number, never one face twice in a row, the thrown one last', () => {
    for (const seed of [0, 1, 7, 42, 1001]) {
      for (const die of [0, 1]) {
        const faces = Array.from({ length: 10 }, (_, k) => tumbleFace(seed, die, k * 80, 900, 6));
        for (const f of faces) expect(f).toBeGreaterThanOrEqual(1);
        for (const f of faces) expect(f).toBeLessThanOrEqual(6);
        faces.slice(1).forEach((f, k) => expect(f).not.toBe(faces[k]));
        expect(tumbleFace(seed, die, 900 - DICE_FINAL_MS, 900, 3)).toBe(3);
      }
    }
    // The same event always tumbles the same way (a replay looks the same).
    expect(tumbleFace(5, 0, 240, 900, 2)).toBe(tumbleFace(5, 0, 240, 900, 2));
  });

  it('keep one size on screen at any zoom', () => {
    const d = new IslandDice();
    d.frame(1.6);
    expect(d.layer.scale.x).toBeCloseTo(1 / 1.6);
    d.frame(1);
    expect(d.layer.scale.x).toBe(1);
  });
});
