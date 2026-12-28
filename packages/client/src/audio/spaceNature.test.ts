/** The far colony's own sounds (З551): the same every time, within the scale, and above the game's cues. */
import { describe, expect, it } from 'vitest';
import { robot, shootingStar } from './nature.ts';
import { scoreOf } from './score/index.ts';

const RATE = 24_000;

describe('the far colony sounds', () => {
  it.each(Object.entries({ robot, shootingStar }))(
    '%s stays over 2 kHz and within −1…1',
    (_n, make) => {
      const a = make(RATE);
      expect(make(RATE)).toEqual(a);
      const peak = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak).toBeLessThanOrEqual(1);
      expect(peak).toBeGreaterThan(0.3);
      // Zero crossings per second of every loud 20 ms give its pitch.
      const step = RATE / 50;
      for (let from = 0; from + step < a.length; from += step) {
        const part = a.subarray(from, from + step);
        if (
          Math.min(
            ...[0, 1, 2, 3].map((k) =>
              Math.max(...part.subarray((k * step) / 4, ((k + 1) * step) / 4)),
            ),
          ) < 0.1
        )
          continue;
        let crossings = 0;
        for (let i = 1; i < part.length; i++)
          if ((part[i] ?? 0) >= 0 !== (part[i - 1] ?? 0) >= 0) crossings++;
        expect((crossings * 50) / 2).toBeGreaterThan(2000);
      }
    },
  );

  it('the skin plays its own soundtrack', () => {
    expect(scoreOf('skin.space')).toBe('skin.space');
  });
});
