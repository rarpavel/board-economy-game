/** #100 decision 7: the D187 verdict and the 8-week window, without a database. */
import { describe, expect, it } from 'vitest';
import { evaluate, formatMetrics, metricsWindow, type Sums } from './metrics.ts';

const base: Sums = {
  weeksWithData: 8,
  cohortD1: 100,
  d1: 30,
  cohortD7: 100,
  d7: 10,
  firstStarted: 10,
  firstFinished: 7,
  matches: 100,
  withHumans: 40,
  humanMatchesEnded: 20,
  rematched: 8,
  hosts: 4,
  inviteesFirstRoll: 6,
  endedMatches: 90,
  medianRealMin: 48,
};

describe('metrics (#100 decision 7)', () => {
  it('the window is the 8 complete weeks before the current one', () => {
    const w = { from: '2027-01-04', to: '2027-03-01' };
    expect(metricsWindow(new Date('2027-03-03T12:00:00Z'))).toEqual(w); // a Wednesday
    expect(metricsWindow(new Date('2027-03-01T00:00:00Z'))).toEqual(w); // its Monday
    expect(metricsWindow(new Date('2027-03-07T23:59:59Z'))).toEqual(w); // its Sunday
  });

  it('stop only when both D7 < 4% and ≥2-human matches < 15% after 8 weeks', () => {
    expect(evaluate('x', base).verdict).toBe('continue');
    expect(evaluate('x', { ...base, d7: 3, withHumans: 14 }).verdict).toBe('stop');
    expect(evaluate('x', { ...base, d7: 3 }).verdict).toBe('continue');
    expect(evaluate('x', { ...base, withHumans: 14 }).verdict).toBe('continue');
    expect(evaluate('x', { ...base, d7: 4, withHumans: 15 }).verdict).toBe('continue');
    expect(evaluate('x', { ...base, d7: 3, withHumans: 14, weeksWithData: 7 }).verdict).toBe(
      'notEnoughData',
    );
    expect(evaluate('x', { ...base, cohortD7: 0, d7: 0 }).verdict).toBe('notEnoughData');
  });

  it('values in basis points, invitees per host in hundredths, empty bases are null', () => {
    const m = evaluate('x', { ...base, hosts: 0, inviteesFirstRoll: 0 });
    const by = Object.fromEntries(m.targets.map((t) => [t.key, t.value]));
    expect(by).toEqual({
      firstMatch: 7000,
      d1: 3000,
      d7: 1000,
      humans: 4000,
      rematch: 4000,
      invitees: null,
      duration: 48,
    });
    expect(evaluate('x', base).targets.find((t) => t.key === 'invitees')?.value).toBe(150);
  });

  it('prints every target with its goal and the verdict', () => {
    const text = formatMetrics(evaluate('2027-01-11', { ...base, medianRealMin: 70 }));
    expect(text).toContain('з 2027-01-11 (8 з 8 тижнів з даними)');
    expect(text).toContain('✓ Дограна перша партія: 70.0% (ціль ≥60%, база 10)');
    expect(text).toContain('✓ Запрошених з першим кидком на хоста: 1.50 (ціль ≥1.5, база 4)');
    expect(text).toContain('✗ Медіана партії: 70 хв (ціль 35–60 хв, база 90)');
    expect(text.split('\n').at(-1)).toBe('Правило 8 тижнів (D187): продовжуємо');
  });
});
