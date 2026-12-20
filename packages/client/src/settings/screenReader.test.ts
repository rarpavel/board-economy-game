/** Issue 106 decision 7: «Я користуюсь скрінрідером» is off until switched on and survives a storage that throws. */
import { describe, expect, it } from 'vitest';
import { screenReaderOn, setScreenReaderOn } from './screenReader.ts';

function memory(): Pick<Storage, 'getItem' | 'setItem'> {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

describe('screen reader setting', () => {
  it('off by default, then as chosen', () => {
    const s = memory();
    expect(screenReaderOn(s)).toBe(false);
    setScreenReaderOn(true, s);
    expect(screenReaderOn(s)).toBe(true);
    setScreenReaderOn(false, s);
    expect(screenReaderOn(s)).toBe(false);
  });

  it('a storage that throws reads as off', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(screenReaderOn(broken)).toBe(false);
    expect(() => setScreenReaderOn(true, broken)).not.toThrow();
  });
});
