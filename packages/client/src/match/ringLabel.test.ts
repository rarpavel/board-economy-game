/** Re-audit r5 u4 L6: the timer ring reads minutes from a minute on («5:30», not «330»). */
import { expect, it } from 'vitest';
import { ringLabel } from './countdown.ts';

it('shows seconds under a minute and m:ss from a minute on', () => {
  expect(ringLabel(0)).toBe('0');
  expect(ringLabel(5)).toBe('5');
  expect(ringLabel(59)).toBe('59');
  expect(ringLabel(60)).toBe('1:00');
  expect(ringLabel(65)).toBe('1:05');
  expect(ringLabel(330)).toBe('5:30');
});
