import { describe, expect, it } from 'vitest';
import { ONBOARDED_KEY, markOnboarded, needsOnboarding } from './state.ts';

const memory = (init: Record<string, string> = {}) => {
  const data = new Map(Object.entries(init));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};

describe('needsOnboarding', () => {
  it('a new device needs it; once done it does not', () => {
    const s = memory();
    expect(needsOnboarding(s)).toBe(true);
    markOnboarded(s);
    expect(needsOnboarding(s)).toBe(false);
    expect(s.getItem(ONBOARDED_KEY)).toBe('1');
  });

  it('a device with a guest from before onboarding skips it', () => {
    expect(needsOnboarding(memory({ 'rollisle.session': 'tok' }))).toBe(false);
  });

  it('blocked storage fails closed: the steps run', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
    };
    expect(needsOnboarding(broken)).toBe(true);
  });
});
