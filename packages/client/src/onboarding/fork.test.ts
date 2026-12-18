import { describe, expect, it } from 'vitest';
import { forkPending, markForkPending } from './Fork.tsx';

const storage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};

describe('solo fork flag (#95 decision 4)', () => {
  it('pending only after onboarding marks it', () => {
    const s = storage();
    expect(forkPending(s)).toBe(false);
    markForkPending(s);
    expect(forkPending(s)).toBe(true);
  });

  it('never again once the offer was seen', () => {
    const s = storage();
    s.setItem('rl.firstOfferSeen', '1');
    markForkPending(s);
    expect(forkPending(s)).toBe(false);
  });
});
