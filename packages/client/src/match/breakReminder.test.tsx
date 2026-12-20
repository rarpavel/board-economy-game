// @vitest-environment jsdom
/** Spec 121 decision 7: the 13–17 break reminder (continuous play, 15-min gap, once per 90-min block). */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { BreakCard } from './BreakCard.tsx';
import {
  BREAK_TICK_MS,
  type BreakClock,
  cardDue,
  EMPTY_CLOCK,
  loadClock,
  markCarded,
  markToasted,
  resumeClock,
  saveClock,
  tickClock,
  toastDue,
} from './breakClock.ts';
import { breakReminderMinutes } from '../net/me.ts';
import { useBreakReminder, type BreakReminder } from './useBreakReminder.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MIN = 60_000;

describe('break clock', () => {
  it('counts continuous play; a gap of 15 min starts again', () => {
    let c = tickClock(EMPTY_CLOCK, 0);
    for (let m = 1; m <= 89; m += 1) c = tickClock(c, m * MIN);
    expect(toastDue(c, 90)).toBe(false);
    c = tickClock(c, 90 * MIN);
    expect(toastDue(c, 90)).toBe(true);
    expect(cardDue(c, 90)).toBe(true);
    const gap = tickClock(c, 105 * MIN);
    expect(gap.playedMs).toBe(0);
    expect(toastDue(gap, 90)).toBe(false);
    // 14 min away still counts as continuous.
    expect(tickClock(c, 104 * MIN).playedMs).toBe(104 * MIN);
  });

  it('time outside a match is not counted; 15 min away starts again', () => {
    const c: BreakClock = { playedMs: 30 * MIN, lastAt: 0, toasted: 0, carded: 0 };
    expect(resumeClock(c, 10 * MIN)).toEqual({ ...c, lastAt: 10 * MIN });
    expect(resumeClock(c, 15 * MIN)).toEqual({ ...EMPTY_CLOCK, lastAt: 15 * MIN });
    expect(resumeClock(EMPTY_CLOCK, 5)).toEqual({ ...EMPTY_CLOCK, lastAt: 5 });
  });

  it('once per block: the toast and the card each once, again after the next 90 min', () => {
    let c: BreakClock = { ...EMPTY_CLOCK, playedMs: 90 * MIN, lastAt: 0 };
    c = markToasted(c, 90);
    expect(toastDue(c, 90)).toBe(false);
    expect(cardDue(c, 90)).toBe(true);
    c = markCarded(c, 90);
    expect(cardDue(c, 90)).toBe(false);
    c = { ...c, playedMs: 180 * MIN };
    expect(toastDue(c, 90)).toBe(true);
    expect(cardDue(c, 90)).toBe(true);
  });

  it('kept on the device; a broken value is an empty clock', () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    const c = { playedMs: 5, lastAt: 7, toasted: 1, carded: 0 };
    saveClock(store, c);
    expect(loadClock(store)).toEqual(c);
    data.set('rl.breakClock', '{oops');
    expect(loadClock(store)).toEqual(EMPTY_CLOCK);
  });
});

describe('policy minutes', () => {
  it('only a positive whole number from /api/me', async () => {
    const tokens = { get: async (): Promise<string | null> => 'tok' };
    const answer = (policy: unknown) => async () => Response.json({ policy });
    expect(await breakReminderMinutes('https://s', tokens, answer({ breakReminderMin: 90 }))).toBe(
      90,
    );
    expect(
      await breakReminderMinutes('https://s', tokens, answer({ breakReminderMin: null })),
    ).toBeNull();
    expect(
      await breakReminderMinutes('https://s', tokens, answer({ breakReminderMin: 0 })),
    ).toBeNull();
    expect(
      await breakReminderMinutes(
        'https://s',
        tokens,
        async () => new Response(null, { status: 500 }),
      ),
    ).toBeNull();
  });
});

describe('on the match screen', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
    localStorage.clear();
  });

  const mount = async (minutes: number | null, onToast: () => void, now: () => number) => {
    let out: BreakReminder | null = null;
    function Probe() {
      out = useBreakReminder(onToast, {
        minutes: async () => minutes,
        now,
        storage: localStorage,
      });
      return out.card ? <BreakCard onOk={out.ackCard} /> : null;
    }
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Probe />
        </I18nProvider>,
      ),
    );
    await act(async () => {
      await Promise.resolve();
    });
    return () => out;
  };

  it('13–17: a toast at 90 minutes, then the card until «Зрозуміло»', async () => {
    let t = 0;
    const onToast = vi.fn();
    await mount(90, onToast, () => t);
    for (let m = 1; m <= 90; m += 1) {
      t = m * MIN;
      act(() => vi.advanceTimersByTime(BREAK_TICK_MS));
    }
    expect(onToast).toHaveBeenCalledOnce();
    expect(host.querySelector('[data-testid=break-card]')?.textContent).toContain(
      'Ти граєш уже 1,5 години. Час на перерву?',
    );
    act(() => host.querySelector<HTMLButtonElement>('[data-testid=break-ok]')?.click());
    expect(host.querySelector('[data-testid=break-card]')).toBeNull();
    t += MIN;
    act(() => vi.advanceTimersByTime(BREAK_TICK_MS));
    expect(onToast).toHaveBeenCalledOnce();
    expect(host.querySelector('[data-testid=break-card]')).toBeNull();
  });

  it('the hub between two matches is not play; a card owed after match A shows on match B', async () => {
    let t = 0;
    const onToast = vi.fn();
    await mount(90, onToast, () => t);
    for (let m = 1; m <= 60; m += 1) {
      t = m * MIN;
      act(() => vi.advanceTimersByTime(BREAK_TICK_MS));
    }
    act(() => root.unmount());
    root = createRoot(host);
    // 10 min in the hub, then the next match.
    t = 70 * MIN;
    await mount(90, onToast, () => t);
    expect(loadClock(localStorage).playedMs).toBe(60 * MIN);
    for (let m = 71; m <= 100; m += 1) {
      t = m * MIN;
      act(() => vi.advanceTimersByTime(BREAK_TICK_MS));
    }
    expect(onToast).toHaveBeenCalledOnce();
    act(() => root.unmount());
    root = createRoot(host);
    t = 101 * MIN;
    await mount(90, onToast, () => t);
    expect(host.querySelector('[data-testid=break-card]')).not.toBeNull();
  });

  it('adults: nothing is counted', async () => {
    let t = 0;
    const onToast = vi.fn();
    await mount(null, onToast, () => t);
    for (let m = 1; m <= 100; m += 1) {
      t = m * MIN;
      act(() => vi.advanceTimersByTime(BREAK_TICK_MS));
    }
    expect(onToast).not.toHaveBeenCalled();
    expect(localStorage.getItem('rl.breakClock')).toBeNull();
  });
});
