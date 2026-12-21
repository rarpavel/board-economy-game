import { describe, expect, it } from 'vitest';
import { cellAt, islandGeometry, tileCoreAt } from './island.ts';

describe('tileCoreAt (round 2 plan H14)', () => {
  const geo = islandGeometry(600, 390, 12);

  it('picks every tile at its middle', () => {
    geo.cells.forEach((c, i) => {
      expect(tileCoreAt(geo, c)).toBe(i);
    });
  });

  it('is the tile under the point wherever it answers, and is smaller than the tile', () => {
    let inTile = 0;
    let inCore = 0;
    for (let x = 0; x <= 600; x += 3) {
      for (let y = 0; y <= 390; y += 3) {
        const p = { x, y };
        const core = tileCoreAt(geo, p);
        const tile = cellAt(geo, p);
        if (tile !== null) inTile++;
        if (core === null) continue;
        inCore++;
        expect(core).toBe(tile);
      }
    }
    expect(inCore).toBeGreaterThan(inTile * 0.2);
    expect(inCore).toBeLessThan(inTile * 0.5);
  });

  it('answers nothing on the water or the plaza', () => {
    expect(tileCoreAt(geo, { x: 2, y: 2 })).toBeNull();
    expect(tileCoreAt(geo, geo.centre)).toBeNull();
  });
});
