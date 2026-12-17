/**
 * χ² tests of room randomness (spec v9 §16 D85: dice and shuffles only through crypto.randomInt, χ² test in CI).
 * Each statistic is checked at p > 1e-6, so a correct generator (real crypto.randomInt, no seed) fails one of the
 * five about once in 200 000 CI runs. At p > 0.001 they failed about one run in 200, on unrelated PRs (PR 180).
 */
import { describe, expect, it } from 'vitest';
import { matchSetup } from './deal.ts';
import { drawSpare } from './match.ts';
import { cryptoRng, rollDie, shuffle } from './random.ts';

/** z for an upper tail of 1e-6. */
const Z_TAIL = 4.753424;

/**
 * Upper 1e-6 critical value of χ² with `df` degrees of freedom (Wilson–Hilferty). In this tail it errs a little
 * high (≤5% at 5 df), which only makes a false failure rarer.
 */
function critical(df: number): number {
  const a = 2 / (9 * df);
  return df * (1 - a + Z_TAIL * Math.sqrt(a)) ** 3;
}

function bump(counts: number[], i: number): void {
  counts[i] = (counts[i] ?? 0) + 1;
}

function chi2(counts: readonly number[], expected: number): number {
  return counts.reduce((sum, c) => sum + (c - expected) ** 2 / expected, 0);
}

describe('χ² of room randomness (D85)', () => {
  it('critical values are at or slightly above the exact χ² quantiles', () => {
    // Exact upper 1e-6 quantiles of χ² for 5, 23 and 380 df.
    for (const [df, exact] of [
      [5, 35.888],
      [23, 70.55],
      [380, 525.72],
    ] as const) {
      expect(critical(df)).toBeGreaterThanOrEqual(exact);
      expect(critical(df)).toBeLessThan(exact * 1.05);
    }
  });

  it('has the power to catch a die that shows 1 one time in fifty too often', () => {
    const n = 120_000;
    const counts = [0, 0, 0, 0, 0, 0];
    let i = 0;
    // Expected χ² ≈ 240 against a critical value of 37.5, so this check does not flake either.
    const biased = { int: (m: number) => (++i % 50 === 0 ? 0 : cryptoRng.int(m)) };
    for (let k = 0; k < n; k++) bump(counts, rollDie(biased) - 1);
    expect(chi2(counts, n / 6)).toBeGreaterThan(critical(5));
  });

  it('120 000 dice are uniform over 1–6', () => {
    const n = 120_000;
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) bump(counts, rollDie(cryptoRng) - 1);
    expect(chi2(counts, n / 6)).toBeLessThan(critical(5));
  });

  it('spare dice of 40 000 glued actions are uniform', () => {
    const { config } = matchSetup(4);
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 40_000; i++)
      for (const d of drawSpare(cryptoRng, config).dice) bump(counts, d - 1);
    expect(chi2(counts, 120_000 / 6)).toBeLessThan(critical(5));
  });

  it('24 000 shuffles of 4 items hit all 24 orders evenly', () => {
    const n = 24_000;
    const seen = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const k = shuffle(cryptoRng, ['a', 'b', 'c', 'd']).join('');
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    expect(seen.size).toBe(24);
    expect(chi2([...seen.values()], n / 24)).toBeLessThan(critical(23));
  });

  it('10 000 deck orders: every card is equally likely at every position', () => {
    const { config } = matchSetup(4);
    const ids = config.deck.map((c) => c.id);
    const n = 10_000;
    const k = ids.length;
    // counts[position][card]
    const counts = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    for (let i = 0; i < n; i++) {
      drawSpare(cryptoRng, config).deckOrder.forEach((id, pos) => {
        bump(counts[pos] ?? [], ids.indexOf(id));
      });
    }
    // Each position is a multinomial over k cards (k − 1 df); positions are summed.
    const stat = counts.reduce((sum, row) => sum + chi2(row, n / k), 0);
    expect(stat).toBeLessThan(critical(k * (k - 1)));
  });
});
