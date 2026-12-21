import { describe, expect, it } from 'vitest';
import { sideBands } from './useMatchFrame.ts';

describe('sideBands (UI redesign M4a, a phone held sideways)', () => {
  const frame = { top: 0, right: 844, bottom: 390, left: 0 };
  it('the rail, the top row and the right column bound the island', () => {
    expect(
      sideBands(
        frame,
        { top: 8, right: 92.4, bottom: 382, left: 8 },
        { top: 8, right: 400, bottom: 48.6, left: 100 },
        { top: 0, right: 844, bottom: 390, left: 504 },
      ),
    ).toEqual({ top: 49, right: 340, bottom: 0, left: 92 });
  });
  it('a missing box is no band', () => {
    expect(sideBands(frame, null, null, null)).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });
});

describe('sideBands with «Для лівої руки»', () => {
  it('the column on the left and the rail on the right swap the bands', () => {
    const frame = { top: 0, right: 844, bottom: 390, left: 0 };
    expect(
      sideBands(frame, { top: 8, right: 836, bottom: 382, left: 752 }, null, {
        top: 0,
        right: 340,
        bottom: 390,
        left: 0,
      }),
    ).toEqual({ top: 0, right: 92, bottom: 0, left: 340 });
  });
});
