import { describe, expect, it } from 'vitest';
import { hintsOn, setHintsOn } from './hints.ts';

const storage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};

describe('«Підказки» setting (#96 decision 5)', () => {
  it('on by default, off once switched off, on again', () => {
    const s = storage();
    expect(hintsOn(s)).toBe(true);
    setHintsOn(false, s);
    expect(hintsOn(s)).toBe(false);
    setHintsOn(true, s);
    expect(hintsOn(s)).toBe(true);
  });
});
