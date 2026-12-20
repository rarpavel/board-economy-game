import { describe, expect, it } from 'vitest';
import { forkStep, markForkPending } from './Fork.tsx';

const storage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};

/** Persona playtest H6: leaving the hub and coming back does not ask the fork question again. */
describe('solo fork step', () => {
  it('starts at the question', () => {
    const s = storage();
    markForkPending(s);
    expect(forkStep(s)).toBe('fork');
  });

  it('keeps an answer given before', () => {
    const s = storage();
    s.setItem('rl.forkPending', 'diff');
    expect(forkStep(s)).toBe('diff');
    s.setItem('rl.forkPending', 'first');
    expect(forkStep(s)).toBe('first');
  });

  it('reads anything else as the question', () => {
    const s = storage();
    s.setItem('rl.forkPending', 'x');
    expect(forkStep(s)).toBe('fork');
  });
});
