import { describe, expect, it } from 'vitest';
import { frameBands, HERO_ROW } from './useMatchFrame.ts';

describe('frameBands (UI redesign M1)', () => {
  const frame = { top: 0, bottom: 844 };

  it('the HUD band ends at the HUD bottom, the dock band starts a hero row above the slots', () => {
    expect(frameBands(frame, { bottom: 132.4 }, { top: 740, height: 80 })).toEqual({
      top: 132,
      bottom: 844 - 740 + HERO_ROW,
    });
  });

  it('a slot row stepped aside leaves the hero row; missing parts are no band', () => {
    expect(frameBands(frame, null, { top: 0, height: 0 })).toEqual({ top: 0, bottom: HERO_ROW });
    expect(frameBands(frame, null, null)).toEqual({ top: 0, bottom: 0 });
  });
});
