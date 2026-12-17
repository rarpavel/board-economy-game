import { describe, expect, it } from 'vitest';
import { DEFAULT_SOUND } from './engine.ts';
import { AUDIO_KEY, SoundStore, parseSound } from './settings.ts';

function storage(init: Record<string, string> = {}) {
  const data = new Map(Object.entries(init));
  return {
    data,
    s: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    },
  };
}

describe('sound settings (#91 decision 6)', () => {
  it('defaults: effects 80, music 50, on; junk falls back field by field', () => {
    expect(parseSound(null)).toEqual(DEFAULT_SOUND);
    expect(parseSound('{')).toEqual(DEFAULT_SOUND);
    expect(parseSound('{"music":37,"effects":"x","on":false}')).toEqual({
      ...DEFAULT_SOUND,
      music: 40,
      on: false,
    });
  });

  it('«−» / «+» move by 10 within 0–100 and persist; nothing is written before a change', () => {
    const { data, s } = storage();
    const store = new SoundStore(s);
    expect(data.size).toBe(0);
    for (let i = 0; i < 7; i++) store.step('music', -1);
    expect(store.get().music).toBe(0);
    store.step('effects', 1);
    store.step('effects', 1);
    store.step('effects', 1);
    expect(store.get().effects).toBe(100);
    expect(new SoundStore(s).get()).toMatchObject({ music: 0, effects: 100 });
    expect(JSON.parse(data.get(AUDIO_KEY) ?? '{}')).toMatchObject({ music: 0, effects: 100 });
  });

  it('music stops in one action: the sound switch (WCAG 1.4.2)', () => {
    const { s } = storage();
    const store = new SoundStore(s);
    let changes = 0;
    store.subscribe(() => changes++);
    store.set({ on: false });
    expect(store.get().on).toBe(false);
    expect(changes).toBe(1);
  });
});
