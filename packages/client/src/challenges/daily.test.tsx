// @vitest-environment jsdom
/** Spec §25 З1020: what the device keeps of the challenge of a day, and its card. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ENGINE_VERSION } from '@rollisle/engine';
import { CALENDAR } from '@rollisle/protocol/daily';
import { dayOf, type DayId } from '@rollisle/protocol/day';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEVICE_MATCH_KEY, savedDeviceMatch } from '../device/deviceMatch.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { goalText } from './daily.ts';
import { DailyCard } from './DailyCard.tsx';
import { challengeName } from './name.ts';
import {
  challengeOfMatch,
  DAILY_PASSED_KEY,
  dailyPassed,
  markChallengeMatch,
  markDailyPassed,
} from './progress.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const t = createTranslator('uk');
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('what the device keeps', () => {
  it('the last day passed with its best round, and nothing of days in a row', () => {
    expect(dailyPassed('2026-12-30')).toBeNull();
    markDailyPassed('2026-12-30', 7);
    markDailyPassed('2026-12-30', 5);
    markDailyPassed('2026-12-30', 8);
    expect(dailyPassed('2026-12-30')).toBe(5);
    markDailyPassed('2026-12-31', 9);
    expect(dailyPassed('2026-12-30')).toBeNull();
    // Yesterday's, finished after today's.
    markDailyPassed('2026-12-30', 3, '2026-12-31');
    expect(dailyPassed('2026-12-31')).toBe(9);
    // The clock was a day ahead and is right again.
    markDailyPassed('2026-12-30', 3, '2026-12-30');
    expect(dailyPassed('2026-12-30')).toBe(3);
    markDailyPassed('2026-12-31', 9);
    localStorage.setItem(DAILY_PASSED_KEY, '{');
    expect(dailyPassed('2026-12-31')).toBeNull();
    markDailyPassed('2026-12-31', 4);
    expect(dailyPassed('2026-12-31')).toBe(4);
  });

  it('which day a match is', () => {
    markChallengeMatch('device-1', '2026-12-31');
    expect(challengeOfMatch('device-1')).toBe('2026-12-31');
  });
});

it('every day of the calendar has its goal in full', () => {
  for (let i = 0; i < CALENDAR; i++) {
    const text = goalText(t, dayOf(new Date(2027, 0, 1 + i, 12)));
    expect(text).not.toMatch(/[{}]|undefined|ui\./);
  }
  expect(challengeName(t, 'uk', '2026-12-31')).toBe('Випробування дня, 31 грудня');
});

describe('the card', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  const today = dayOf(new Date());
  const show = (onStart: (what: DayId | 'saved') => void): HTMLButtonElement => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <DailyCard busy={false} warned={false} onStart={onStart} />
        </I18nProvider>,
      ),
    );
    return host.querySelector('[data-testid="daily-start"]') as HTMLButtonElement;
  };
  const save = (day: DayId | null): void =>
    localStorage.setItem(
      DEVICE_MATCH_KEY,
      JSON.stringify({
        v: day === null ? 1 : 3,
        engine: ENGINE_VERSION,
        matchId: 'device-1',
        setup: day === null ? { kind: 'solo' } : { kind: 'daily', day },
        state: { round: 4, status: 'playing' },
      }),
    );

  it("starts today's; once passed it says so and offers another try", () => {
    const start = vi.fn();
    const button = show(start);
    act(() => button.click());
    expect(start).toHaveBeenCalledExactlyOnceWith(today);
    act(() => root.unmount());
    root = createRoot(host);
    markDailyPassed(today, 6);
    expect(show(start).textContent).toBe('Ще раз');
    expect(host.textContent).toContain('Пройдено, раунд 6 з');
  });

  it('left open past midnight, shows the new day before it starts it', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 5, 23, 58) });
    try {
      const start = vi.fn();
      const button = show(start);
      vi.setSystemTime(new Date(2027, 0, 6, 0, 1));
      act(() => button.click());
      expect(start).not.toHaveBeenCalled();
      expect(host.textContent).toContain('6 січня');
      act(() => button.click());
      expect(start).toHaveBeenCalledExactlyOnceWith('2027-01-06');
      vi.setSystemTime(new Date(2027, 0, 7, 9));
      act(() => void document.dispatchEvent(new Event('visibilitychange')));
      expect(host.textContent).toContain('7 січня');
    } finally {
      vi.useRealTimers();
    }
  });

  it("goes on with today's unfinished one", () => {
    save(today);
    expect(savedDeviceMatch()).toEqual({ challenge: today, round: 4 });
    const start = vi.fn();
    const button = show(start);
    expect(button.textContent).toBe('Продовжити');
    expect(host.textContent).not.toContain('зникне');
    act(() => button.click());
    expect(start).toHaveBeenCalledExactlyOnceWith('saved');
  });

  it('says that another unfinished match gives way', () => {
    save(null);
    show(vi.fn());
    expect(host.textContent).toContain('Незакінчена партія на цьому пристрої зникне.');
  });
});
