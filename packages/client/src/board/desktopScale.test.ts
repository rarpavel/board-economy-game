import { describe, expect, it } from 'vitest';
import { desktopBoardScale } from './BoardCanvas.tsx';

describe('desktopBoardScale (issue 103 decision 2)', () => {
  it('is 1 outside desktop and where the column is not wider than the canvas', () => {
    expect(desktopBoardScale(360, 640)).toBe(1);
    expect(desktopBoardScale(1000, 800)).toBe(1);
    expect(desktopBoardScale(1024, 640)).toBe(1);
  });

  it('follows the board column on a wide window', () => {
    // 1440: 1440 − 240 − 403.2 − 64 = 732.8 px of board for 600 canvas px.
    expect(desktopBoardScale(1440, 900)).toBeCloseTo(732.8 / 600, 5);
    expect(desktopBoardScale(1920, 1080)).toBeCloseTo((1920 - 240 - 440 - 64) / 600, 5);
  });
});
