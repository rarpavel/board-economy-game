import { describe, expect, it } from 'vitest';
import { loadPlayChoice, PLAY_CHOICE_KEY, replayOptions, savePlayChoice } from './playChoice.ts';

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

describe('replayOptions (scenario audit r1 group 5 H4)', () => {
  const base = { noTimers: false, calmPace: false } as const;

  it('replays the clock the room really had', () => {
    expect(replayOptions(base, { limitMin: 20, learningPace: true }, false)).toEqual({
      ...base,
      limitMin: 20,
      learningPace: true,
    });
  });

  it('keeps a pace this start sent before the lobby showed it (the third «Нова гра»)', () => {
    const second = replayOptions(base, { limitMin: 20, learningPace: true }, false);
    expect(replayOptions(second, { limitMin: 20, learningPace: false }, true).learningPace).toBe(
      true,
    );
  });

  it('drops the pace when neither the room nor the start had it', () => {
    expect(replayOptions(base, { limitMin: 40, learningPace: false }, false).learningPace).toBe(
      false,
    );
  });
});
