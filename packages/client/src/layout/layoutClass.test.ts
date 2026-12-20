import { describe, expect, it } from 'vitest';
import { layoutClass } from './layoutClass.ts';

describe('layoutClass (issue 103 decision 1, D207)', () => {
  it.each([
    [1024, 640, 'desktop'],
    [1024, 768, 'desktop'],
    [1440, 900, 'desktop'],
    [1920, 1080, 'desktop'],
    [1023, 768, 'tablet'],
    [1024, 600, 'tablet'],
    [800, 1280, 'tablet'],
    [1000, 480, 'phoneLandscape'],
    [360, 640, 'phonePortrait'],
    [390, 844, 'phonePortrait'],
  ] as const)('%i × %i → %s', (width, height, expected) => {
    expect(layoutClass({ width, height })).toBe(expected);
  });
});
