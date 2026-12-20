import { describe, expect, it } from 'vitest';
import { leftHandOn, setLeftHand } from './leftHand.ts';

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
}

describe('«Для лівої руки» (issue 104 decision 2)', () => {
  it('is off by default and remembers the choice', () => {
    const s = memory();
    expect(leftHandOn(s)).toBe(false);
    setLeftHand(true, s);
    expect(leftHandOn(s)).toBe(true);
    setLeftHand(false, s);
    expect(leftHandOn(s)).toBe(false);
  });

  it('stays off when storage throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
    };
    expect(leftHandOn(broken)).toBe(false);
  });
});
