/** Re-audit r3 i4 M3: buildings blend two mip levels only on a match's board at full power. */
import { describe, expect, it } from 'vitest';
import { buildingMipmapFilter } from './autoPower.ts';

describe('buildingMipmapFilter', () => {
  it('blends at full power on a board that watches its frames', () => {
    expect(buildingMipmapFilter(true, 0, false)).toBe('linear');
  });

  it('keeps the nearest level in economy, after a step down and on a bench', () => {
    expect(buildingMipmapFilter(true, 0, true)).toBe('nearest');
    expect(buildingMipmapFilter(true, 1, false)).toBe('nearest');
    expect(buildingMipmapFilter(true, 2, false)).toBe('nearest');
    expect(buildingMipmapFilter(false, 0, false)).toBe('nearest');
  });
});
