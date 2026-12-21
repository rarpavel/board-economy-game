/** Re-audit r3 i2 M2: the event badge on the plaza keeps to the island's size. */
import { describe, expect, it } from 'vitest';
import { BADGE_FONT_PX, BADGE_HEIGHT_PX, badgeGain, MIN_BADGE_FONT_CSS_PX } from './plazaBadge.ts';

describe('badgeGain', () => {
  it('keeps the canvas size where the island is big (upright phone, desktop)', () => {
    // 390×844: plate 20 CSS px tall over 27 px cells; 1440×900: 38 px over 55 px cells.
    expect(badgeGain(20 / BADGE_HEIGHT_PX, 27)).toBe(1);
    expect(badgeGain(38 / BADGE_HEIGHT_PX, 55)).toBe(1);
  });

  it('shrinks the plate on a phone held sideways (44 px plate over 21 px cells)', () => {
    const display = 44 / BADGE_HEIGHT_PX;
    const g = badgeGain(display, 21);
    expect(BADGE_HEIGHT_PX * display * g).toBeLessThanOrEqual(21);
    expect(BADGE_FONT_PX * display * g).toBeGreaterThanOrEqual(MIN_BADGE_FONT_CSS_PX);
  });

  it('never makes the text unreadable', () => {
    const display = 44 / BADGE_HEIGHT_PX;
    expect(BADGE_FONT_PX * display * badgeGain(display, 4)).toBeCloseTo(MIN_BADGE_FONT_CSS_PX);
  });

  it('is 1 for a canvas not laid out yet', () => {
    expect(badgeGain(0, 20)).toBe(1);
    expect(badgeGain(1, 0)).toBe(1);
  });
});
