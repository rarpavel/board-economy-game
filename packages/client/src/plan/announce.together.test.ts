/** Spec §25 З1000: what the holder of a shared device hears, and what the journal of all of them gets. */
import { expect, it } from 'vitest';
import { tableSay } from './announce.ts';

const own = { level: 'assertive', text: 'Твій борг: 50' } as const;
const open = { level: 'polite', text: 'Рента: Ігор 50' } as const;

it('the holder hears their own line; the journal gets the open one or none', () => {
  expect(tableSay(own, null)).toEqual({ ...own, journal: null });
  expect(tableSay(own, open)).toEqual({ ...own, journal: open.text });
  expect(tableSay({ ...own, journal: null }, { ...open, journal: null })?.journal).toBeNull();
  expect(tableSay(null, open)).toBe(open);
  expect(tableSay(null, null)).toBeNull();
});
