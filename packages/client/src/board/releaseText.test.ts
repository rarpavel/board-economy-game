/** Spec §25 З710: PixiJS's text cache does not keep a board that is gone. */
import { describe, expect, it } from 'vitest';
import { IslandDice } from './islandDice.ts';
import { PlazaBadge } from './plazaBadge.ts';
import { Text, type Container } from 'pixi.js';

function texts(c: Container): Text[] {
  return c.children.flatMap((x) => (x instanceof Text ? [x] : texts(x)));
}

describe('releaseText', () => {
  it.each([
    ['the dice sum', () => new IslandDice()],
    ['the plaza badge', () => new PlazaBadge()],
  ])('%s: its style no longer knows it, and it may still be touched', (_name, make) => {
    const part = make();
    const [text] = texts(part.layer);
    expect(text?.style.listenerCount('update')).toBe(1);
    part.release();
    expect(text?.style.listenerCount('update')).toBe(0);
    expect(() => {
      if (text !== undefined) text.text = '5';
    }).not.toThrow();
  });
});
