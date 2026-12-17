import { describe, expect, it } from 'vitest';
import {
  ECONOMY_KEY,
  MOTION_KEY,
  MotionStore,
  resolveEconomy,
  resolveMode,
  type MotionEnv,
} from './settings.ts';

function env(stored: Record<string, string> = {}, reduced = false) {
  const data = new Map(Object.entries(stored));
  const listeners: (() => void)[] = [];
  const query = {
    matches: reduced,
    addEventListener: (_: string, l: () => void) => listeners.push(l),
  };
  const e: MotionEnv = {
    storage: {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
    },
    reducedQuery: query as unknown as MotionEnv['reducedQuery'],
    power: () => new Promise(() => undefined),
  };
  const systemChange = (r: boolean): void => {
    query.matches = r;
    for (const l of listeners) l();
  };
  return { e, data, systemChange };
}

describe('animation mode resolution (#89 decision 2)', () => {
  it('stored choice × system setting', () => {
    expect(resolveMode('system', false)).toBe('normal');
    expect(resolveMode('system', true)).toBe('reduced');
    for (const m of ['normal', 'fast', 'reduced', 'none'] as const) {
      expect(resolveMode(m, false)).toBe(m);
      expect(resolveMode(m, true)).toBe(m);
    }
  });

  it('economy: manual switch wins; auto follows a low battery or the data saver (D32)', () => {
    const none = { batteryLow: false, saveData: false };
    expect(resolveEconomy('auto', none)).toBe(false);
    expect(resolveEconomy('auto', { ...none, batteryLow: true })).toBe(true);
    expect(resolveEconomy('auto', { ...none, saveData: true })).toBe(true);
    expect(resolveEconomy('on', none)).toBe(true);
    expect(resolveEconomy('off', { batteryLow: true, saveData: true })).toBe(false);
  });
});

describe('motion settings store', () => {
  it('no stored value follows the system live', () => {
    const { e, systemChange } = env();
    const s = new MotionStore(e);
    let calls = 0;
    s.subscribe(() => calls++);
    expect(s.get().mode).toBe('normal');
    systemChange(true);
    expect(s.get()).toMatchObject({ choice: 'system', mode: 'reduced' });
    expect(calls).toBe(1);
  });

  it('an explicit choice is saved and wins over the system', () => {
    const { e, data, systemChange } = env({}, true);
    const s = new MotionStore(e);
    s.setChoice('fast');
    expect(data.get(MOTION_KEY)).toBe('fast');
    systemChange(false);
    systemChange(true);
    expect(s.get().mode).toBe('fast');
    // A new store (reload) reads it back.
    expect(new MotionStore(e).get()).toMatchObject({ choice: 'fast', mode: 'fast' });
  });

  it('nothing is written until the player chooses', () => {
    const { e, data, systemChange } = env({});
    const s = new MotionStore(e);
    systemChange(true);
    s.setHints({ batteryLow: true, saveData: false });
    expect(s.get().mode).toBe('reduced');
    expect(data.size).toBe(0);
  });

  it('junk in storage reads as the default', () => {
    const { e, data } = env({ [MOTION_KEY]: 'warp', [ECONOMY_KEY]: 'maybe' });
    const s = new MotionStore(e);
    expect(s.get()).toMatchObject({ choice: 'system', economyChoice: 'auto', economy: false });
    expect([...data.keys()].sort()).toEqual([ECONOMY_KEY, MOTION_KEY].sort());
    s.setEconomy('on');
    expect(s.get().economy).toBe(true);
    s.setHints({ batteryLow: true, saveData: false });
    s.setEconomy('auto');
    expect(s.get().economy).toBe(true);
  });
});
