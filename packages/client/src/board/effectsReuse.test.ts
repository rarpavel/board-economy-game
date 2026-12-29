/** З634, D894: a tile's mark drawn with a graphic a coin or dust used before stands on its tile, not beside it. */
import { expect, it } from 'vitest';
import { BoardEffects } from './effects.ts';

const TILE = [
  { x: 10, y: 10 },
  { x: 30, y: 10 },
  { x: 30, y: 30 },
  { x: 10, y: 30 },
];

it('an outline and a flash after dust are at the board’s origin', () => {
  const fx = new BoardEffects();
  fx.dust({ x: 200, y: 150 }, 3, 0xffffff);
  fx.step(60_000);
  expect(fx.busy).toBe(false);
  fx.outline(TILE, 0x3344ee, 0, 600);
  fx.flash(TILE, 0x3344ee, 0, 600);
  fx.step(100);
  const shown = fx.layer.children.filter((c) => c.visible);
  expect(shown).toHaveLength(2);
  expect(shown.map((c) => [c.position.x, c.position.y])).toEqual([
    [0, 0],
    [0, 0],
  ]);
});
