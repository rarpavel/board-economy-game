import { describe, expect, it } from 'vitest';
import { matchSetup } from './deal.ts';
import { RoomSettingsModel } from './room-settings.ts';

const defaults = {
  limitMin: 40,
  stepSec: 30,
  reserveSec: 60,
  calmPace: false,
  learningPace: false,
  noTimers: false,
};

describe('room settings model (#68, D143, Р4-К3, Р6-К5)', () => {
  it('defaults; create options are the host values', () => {
    expect(new RoomSettingsModel(4).effective(false, 1)).toEqual(defaults);
    expect(new RoomSettingsModel(5).effective(false, 1).limitMin).toBe(25);
    expect(
      new RoomSettingsModel(4, { limitMin: 60, stepSec: 45, calmPace: true }).effective(false, 1),
    ).toEqual({ ...defaults, limitMin: 60, stepSec: 45, calmPace: true });
  });

  it('a newcomer brings the learning values; they go when the newcomer leaves', () => {
    const m = new RoomSettingsModel(4);
    expect(m.learningAuto(true)).toBe(true);
    expect(m.effective(true, 2)).toEqual({
      ...defaults,
      limitMin: 20,
      stepSec: 60,
      reserveSec: 120,
      learningPace: true,
    });
    expect(m.effective(false, 1)).toEqual(defaults);
  });

  it('host edits stay when the newcomer leaves; the host may switch learning off', () => {
    const m = new RoomSettingsModel(4);
    expect(m.apply({ stepSec: 45 }, 2)).toBeNull();
    expect(m.effective(true, 2)).toMatchObject({ stepSec: 45, limitMin: 20, learningPace: true });
    expect(m.effective(false, 1)).toMatchObject({ stepSec: 45, limitMin: 40, learningPace: false });
    expect(m.apply({ learningPace: false }, 2)).toBeNull();
    expect(m.learningAuto(true)).toBe(false);
    expect(m.effective(true, 2)).toMatchObject({ learningPace: false, limitMin: 40 });
  });

  it('«Без таймерів» only with one person; it lapses when a second joins', () => {
    const m = new RoomSettingsModel(2);
    expect(m.apply({ noTimers: true }, 2)).toBe('INVALID_MESSAGE');
    expect(m.effective(false, 1).noTimers).toBe(false);
    expect(m.apply({ noTimers: true, calmPace: true }, 1)).toBeNull();
    expect(m.effective(false, 1)).toMatchObject({ noTimers: true, calmPace: true });
    expect(m.effective(false, 2).noTimers).toBe(false);
  });

  it.each([
    ['default', {}, false, 1, { turnTimerSec: 30, auctionSec: 10 }, { noTimers: false }],
    ['calm', { calmPace: true }, false, 1, { turnTimerSec: 60, auctionSec: 20 }, { calm: true }],
    [
      'learning',
      {},
      true,
      2,
      { turnTimerSec: 60, auctionSec: 15, matchLimitMin: 20, reserveSec: 120 },
      { learning: true, postZapasMs: 24_000 },
    ],
    [
      'calm + learning',
      { calmPace: true },
      true,
      2,
      { turnTimerSec: 60, auctionSec: 20, debtTimerSec: 90 },
      { learning: true, calm: true, postZapasMs: 24_000 },
    ],
    ['noTimers', { noTimers: true }, false, 1, { turnTimerSec: 30 }, { noTimers: true }],
  ] as const)(
    'matchSetup from the effective settings: %s',
    (_, patch, newcomer, people, settings, timing) => {
      const m = new RoomSettingsModel(4);
      expect(m.apply(patch, people)).toBeNull();
      const setup = matchSetup(4, m.host(newcomer, people));
      expect(setup.settings).toMatchObject(settings);
      expect(setup.timing).toMatchObject(timing);
    },
  );
});
