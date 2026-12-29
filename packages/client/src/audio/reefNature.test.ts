/** The reef's own sounds (З961): the same every time, within the scale, and clear of the game's cues (500 Hz–2 kHz). */
import { describe, expect, it } from 'vitest';
import { bubbles, whale } from './nature.ts';
import { scoreOf } from './score/index.ts';

const RATE = 24_000;

/** Pitch of every loud 20 ms, from its zero crossings. */
function pitches(a: Float32Array): number[] {
  const step = RATE / 50;
  const out: number[] = [];
  for (let from = 0; from + step < a.length; from += step) {
    const part = a.subarray(from, from + step);
    const quarter = [0, 1, 2, 3].map((k) =>
      Math.max(...part.subarray((k * step) / 4, ((k + 1) * step) / 4).map(Math.abs)),
    );
    if (Math.min(...quarter) < 0.1) continue;
    let crossings = 0;
    for (let i = 1; i < part.length; i++)
      if ((part[i] ?? 0) >= 0 !== (part[i - 1] ?? 0) >= 0) crossings++;
    out.push((crossings * 50) / 2);
  }
  return out;
}

describe('the reef sounds', () => {
  it.each(Object.entries({ bubbles, whale }))('%s is the same twice, within −1…1', (_n, make) => {
    const a = make(RATE);
    expect(make(RATE)).toEqual(a);
    const peak = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak).toBeLessThanOrEqual(1);
    expect(peak).toBeGreaterThan(0.3);
    expect(pitches(a).length).toBeGreaterThan(5);
  });

  it('bubbles stay over the cues and the whale under them', () => {
    expect(Math.min(...pitches(bubbles(RATE)))).toBeGreaterThan(2000);
    expect(Math.max(...pitches(whale(RATE)))).toBeLessThan(500);
  });

  it('the skin plays its own soundtrack', () => {
    expect(scoreOf('skin.reef')).toBe('skin.reef');
  });
});
