/**
 * Issue 108 (З770, WCAG 1.4.1): the five player colours stay apart for a player with protanopia, deuteranopia or
 * tritanopia. A port of the audits' script (R6-4, D2): Machado 2009 at full severity, ΔE76 in Lab, 20 as the limit
 * under which the audits called two colours merging. Colour is never the only sign: each player also has a flag shape.
 */
import { describe, expect, it } from 'vitest';
import { color } from './tokens.ts';

type Triple = readonly [number, number, number];

const SIMULATION: Readonly<Record<string, readonly [Triple, Triple, Triple]>> = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

const MIN_DELTA_E = 20;
const PLAYERS = [1, 2, 3, 4, 5] as const;

function linear(hex: string): Triple {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return [r, g, b];
}

const dot = (a: Triple, b: Triple): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (v: number): number => Math.max(0, Math.min(1, v));

function lab(c: Triple): Triple {
  const f = (v: number): number => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const x = f(dot([0.4124, 0.3576, 0.1805], c) / 0.95047);
  const y = f(dot([0.2126, 0.7152, 0.0722], c));
  const z = f(dot([0.0193, 0.1192, 0.9505], c) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

describe('player colours under colour blindness', () => {
  it.each(Object.entries(SIMULATION))('%s: every pair keeps ΔE ≥ 20', (_, [r, g, b]) => {
    const seen = PLAYERS.map((n) => {
      const c = linear(color(`player-${n}`));
      return lab([clamp(dot(r, c)), clamp(dot(g, c)), clamp(dot(b, c))]);
    });
    seen.forEach((p, i) => {
      seen.slice(i + 1).forEach((q, k) => {
        const delta = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        expect(delta, `player ${i + 1} and ${i + k + 2}`).toBeGreaterThanOrEqual(MIN_DELTA_E);
      });
    });
  });
});
