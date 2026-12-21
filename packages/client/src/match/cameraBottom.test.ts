import { describe, expect, it } from 'vitest';
import { cameraBottom, zoomRoom } from './useMatchFrame.ts';

describe('cameraBottom and zoomRoom (round 2 C5)', () => {
  const frame = { top: 0, bottom: 640 };
  it('the dock band, or from the highest card to the frame bottom; boxes of no height do not count', () => {
    expect(cameraBottom(frame, 114, 160, [])).toBe(160);
    expect(cameraBottom(frame, 114, 160, [{ top: 300, height: 0 }])).toBe(160);
    expect(
      cameraBottom(frame, 114, 160, [
        { top: 300, height: 230 },
        { top: 520, height: 64 },
      ]),
    ).toBe(340);
    expect(cameraBottom(frame, 114, 160, [{ top: 560, height: 64 }])).toBe(160);
  });
  it('the island keeps 28 % of the frame above a tall card', () => {
    // 560 high: the strip would be 140 − 114 = 26 px; it keeps 157 px and the card covers the island's bottom.
    expect(cameraBottom({ top: 0, bottom: 560 }, 114, 160, [{ top: 140, height: 300 }])).toBe(289);
  });
  it('a column, a row or none', () => {
    expect(zoomRoom(200)).toBe('column');
    expect(zoomRoom(80)).toBe('row');
    expect(zoomRoom(40)).toBe('none');
  });
});
