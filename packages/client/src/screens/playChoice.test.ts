import { describe, expect, it } from 'vitest';
import { loadPlayChoice, PLAY_CHOICE_KEY, savePlayChoice } from './playChoice.ts';

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
  } as Storage;
}

describe('play choice (#93 decision 2)', () => {
  it('remembers the last choice and ignores anything else in storage', () => {
    const s = memory();
    expect(loadPlayChoice(s)).toBeNull();
    savePlayChoice(s, 'friends');
    expect(loadPlayChoice(s)).toBe('friends');
    s.setItem(PLAY_CHOICE_KEY, 'quick');
    expect(loadPlayChoice(s)).toBeNull();
  });

  it('storage that throws (private mode) neither breaks loading nor saving', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    } as unknown as Storage;
    expect(loadPlayChoice(broken)).toBeNull();
    expect(() => savePlayChoice(broken, 'bots')).not.toThrow();
  });
});
