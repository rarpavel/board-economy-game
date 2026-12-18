import { describe, expect, it } from 'vitest';
import { LIMIT_CHOICES, realMin, withValue } from './roomSettings.ts';

describe('room settings (#68, D254)', () => {
  it('honest real minutes per tempo (texts-v1 §6.2 examples)', () => {
    const base = { calmPace: false, learningPace: false };
    expect(realMin({ ...base, limitMin: 40 })).toBe(60);
    expect(realMin({ ...base, limitMin: 20, learningPace: true })).toBe(50);
    expect(realMin({ ...base, limitMin: 40, calmPace: true })).toBe(90);
    expect(realMin({ limitMin: 20, calmPace: true, learningPace: true })).toBe(50);
  });

  it('limit choices 15–90 by 5; an odd value still shows', () => {
    expect(LIMIT_CHOICES[0]).toBe(15);
    expect(LIMIT_CHOICES.at(-1)).toBe(90);
    expect(withValue([15, 30], 20)).toEqual([15, 20, 30]);
  });
});
