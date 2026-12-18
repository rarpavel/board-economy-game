import { describe, expect, it } from 'vitest';
import {
  IDLE_PAUSE_MS,
  SOLO_PAUSE_MAX_MS,
  SOLO_PAUSE_TOTAL_MS,
  SoloPause,
  STILL_THERE_MS,
} from './solo-pause.ts';

const MIN = 60_000;

describe('«Без таймерів» idle prompt (#68 rule 2, D144)', () => {
  it('3 min of waiting → «Продовжити?» once; 10 min → pause', () => {
    const p = new SoloPause(true);
    p.observe(true, 0);
    expect(p.nextWake(0)).toBe(STILL_THERE_MS);
    expect(p.tick(2 * MIN)).toEqual({ stillThere: false, change: null });
    expect(p.tick(STILL_THERE_MS)).toEqual({ stillThere: true, change: null });
    expect(p.tick(STILL_THERE_MS + 1)).toEqual({ stillThere: false, change: null });
    expect(p.nextWake(STILL_THERE_MS)).toBe(IDLE_PAUSE_MS);
    expect(p.tick(IDLE_PAUSE_MS)).toEqual({ stillThere: false, change: 'paused' });
    expect(p.paused).toBe(true);
  });

  it('an action or «Продовжити» starts the count again; bots playing do not count', () => {
    const p = new SoloPause(true);
    p.observe(true, 0);
    expect(p.tick(STILL_THERE_MS).stillThere).toBe(true);
    expect(p.activity(STILL_THERE_MS + 10)).toBeNull();
    expect(p.tick(2 * STILL_THERE_MS).stillThere).toBe(false);
    expect(p.tick(2 * STILL_THERE_MS + 10).stillThere).toBe(true);
    p.observe(false, 2 * STILL_THERE_MS + 20);
    expect(p.nextWake(2 * STILL_THERE_MS + 20)).toBeNull();
    expect(p.tick(10 * IDLE_PAUSE_MS)).toEqual({ stillThere: false, change: null });
  });

  it('with timers on there is no idle prompt (the step timers handle it)', () => {
    const p = new SoloPause(false);
    p.observe(true, 0);
    expect(p.nextWake(0)).toBeNull();
    expect(p.tick(IDLE_PAUSE_MS)).toEqual({ stillThere: false, change: null });
  });

  it('a pause for inactivity ends with «Продовжити» (activity)', () => {
    const p = new SoloPause(true);
    p.observe(true, 0);
    p.tick(STILL_THERE_MS);
    expect(p.tick(IDLE_PAUSE_MS).change).toBe('paused');
    expect(p.set('background', false, IDLE_PAUSE_MS + 5)).toBeNull();
    expect(p.paused).toBe(true);
    expect(p.activity(IDLE_PAUSE_MS + MIN)).toBe('resumed');
    expect(p.pausedMs(IDLE_PAUSE_MS + MIN)).toBe(MIN);
  });
});

describe('«Пауза в соло» (#68 rule 3, D107, D194, D223)', () => {
  it('background or a drop pauses; the match goes on only when every reason ended', () => {
    const p = new SoloPause(false);
    expect(p.set('background', true, 0)).toBe('paused');
    expect(p.set('disconnected', true, 1000)).toBeNull();
    expect(p.set('background', false, 2000)).toBeNull();
    expect(p.set('disconnected', false, 3000)).toBe('resumed');
    expect(p.paused).toBe(false);
    expect(p.pausedMs(10_000)).toBe(3000);
  });

  it('one pause past 30 min ends the match', () => {
    const p = new SoloPause(false);
    p.set('background', true, 0);
    expect(p.nextWake(0)).toBe(SOLO_PAUSE_MAX_MS);
    expect(p.over(SOLO_PAUSE_MAX_MS - 1)).toBe(false);
    expect(p.over(SOLO_PAUSE_MAX_MS)).toBe(true);
  });

  it('three pauses of 25 min: the third ends the match at 60 min in all', () => {
    const p = new SoloPause(false);
    let t = 0;
    for (let i = 0; i < 2; i++) {
      p.set('background', true, t);
      t += 25 * MIN;
      expect(p.over(t)).toBe(false);
      p.set('background', false, t);
      t += MIN;
    }
    p.set('background', true, t);
    expect(p.nextWake(t)).toBe(t + 10 * MIN);
    expect(p.over(t + 10 * MIN - 1)).toBe(false);
    expect(p.over(t + 10 * MIN)).toBe(true);
    expect(p.pausedMs(t + 10 * MIN)).toBe(SOLO_PAUSE_TOTAL_MS);
  });

  it('the snapshot keeps the totals and a running pause across a restart', () => {
    const p = new SoloPause(false);
    p.set('background', true, 0);
    p.set('background', false, 20 * MIN);
    p.set('disconnected', true, 30 * MIN);
    const snap = p.snapshot();
    expect(snap).toEqual({ pauseMsTotal: 20 * MIN, pauseStartedAt: 30 * MIN });
    // The new machine starts 5 min later; the person is disconnected until it rejoins.
    const r = new SoloPause(false, snap);
    expect(r.set('disconnected', true, 35 * MIN)).toBe('paused');
    expect(r.pausedMs(35 * MIN)).toBe(25 * MIN);
    expect(r.over(60 * MIN)).toBe(true);
  });
});
