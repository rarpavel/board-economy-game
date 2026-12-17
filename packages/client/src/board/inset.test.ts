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
});
