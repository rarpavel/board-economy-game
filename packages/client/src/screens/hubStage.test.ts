import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_ROOM_SKIN } from '../skin/roomSkin.ts';
import { hubStill } from './HubStage.tsx';

describe('hubStill (re-audit H9)', () => {
  it('shows the still of the field picked for the rooms', () => {
    expect(hubStill('skin.island').src).toMatch(/still-island/);
    expect(hubStill(DEFAULT_ROOM_SKIN).src).toMatch(/still-ua/);
  });

  it('falls back to the default field for a field without a still', () => {
    expect(hubStill('skin.test')).toEqual(hubStill(DEFAULT_ROOM_SKIN));
  });

  it('paints the page in the still edge water, a design token', () => {
    for (const s of ['skin.island', DEFAULT_ROOM_SKIN])
      expect(hubStill(s).water).toMatch(/^var\(--hub-water-[a-z]+\)$/);
  });
});

describe('hub still mask (round-4 audit u1 M1)', () => {
  /** Width and height of a lossy WebP (VP8 frame header). */
  const size = (file: string): [number, number] => {
    const b = readFileSync(new URL(`./hub/${file}`, import.meta.url));
    expect(b.toString('latin1', 12, 16)).toBe('VP8 ');
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  };

  it('feathers a frame of the stills own shape, so it fits the contained picture', () => {
    const css = readFileSync(new URL('../app/styles/hub.css', import.meta.url), 'utf8');
    const box = /viewBox='0 0 (\d+) (\d+)'/.exec(css);
    expect(box).not.toBeNull();
    for (const f of ['still-ua.webp', 'still-island.webp'])
      expect(size(f)).toEqual([Number(box?.[1]), Number(box?.[2])]);
  });
});
