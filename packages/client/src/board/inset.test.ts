import { describe, expect, it } from 'vitest';
import { coveredBottom } from './inset.ts';

const BOARD = { top: 210, bottom: 600 };

describe('coveredBottom (Z1)', () => {
  it('nothing over the board covers nothing', () => {
    expect(coveredBottom(BOARD, [], 390)).toBe(0);
    expect(coveredBottom(BOARD, [{ top: 600, bottom: 700 }], 390)).toBe(0);
    expect(coveredBottom(BOARD, [{ top: 100, bottom: 210 }], 390)).toBe(0);
  });

  it('the highest overlapping card counts, in canvas px', () => {
    // 360×560: the buy card starts at 268 page px, the canvas shows 390 px in 390 page px.
    expect(
      coveredBottom(
        BOARD,
        [
          { top: 268, bottom: 550 },
          { top: 400, bottom: 450 },
        ],
        390,
      ),
    ).toBe(332);
    // Page px to canvas px: a board shown at half size.
    expect(coveredBottom(BOARD, [{ top: 405, bottom: 600 }], 780)).toBe(390);
  });

  it('a card above the board top covers all of it', () => {
    expect(coveredBottom(BOARD, [{ top: 150, bottom: 650 }], 390)).toBe(390);
  });

  it('a card beside the board covers nothing (landscape and desktop side panel)', () => {
    // 844×390: the canvas spans 0–560 px across, the action bar sits at 572–832 and overlaps it only vertically.
    const board = { top: 36, bottom: 354, left: 0, right: 560 };
    expect(coveredBottom(board, [{ top: 120, bottom: 380, left: 572, right: 832 }], 318)).toBe(0);
    // Touching edges do not overlap either.
    expect(coveredBottom(board, [{ top: 120, bottom: 380, left: 560, right: 832 }], 318)).toBe(0);
  });

  it('a card that shares columns with the board still covers it', () => {
    const board = { top: 210, bottom: 600, left: 0, right: 390 };
    expect(coveredBottom(board, [{ top: 405, bottom: 600, left: 380, right: 700 }], 780)).toBe(390);
    // A card without horizontal edges keeps the old, vertical-only rule.
    expect(coveredBottom(board, [{ top: 405, bottom: 600 }], 780)).toBe(390);
  });
});
