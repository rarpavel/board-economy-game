// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { finishMotion } from '../motion/clock.ts';
import { CASH_DELTA_MS, CASH_WAIT_MS, type MotionMode } from '../motion/timing.ts';
import { CashCounter, cashCountMs } from './CashCounter.tsx';
import { createMoneyFeed, type MoneyFeed } from './moneyFeed.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  finishMotion();
  vi.useRealTimers();
});

const render = (cash: number, mode: MotionMode, feed?: MoneyFeed): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <CashCounter seat={1} cash={cash} feed={feed} mode={mode} />
      </I18nProvider>,
    ),
  );
const digits = (): string =>
  (host.querySelector('[data-testid="cash"]')?.textContent ?? '').replace(/\D/g, '');
const delta = (): Element | null => host.querySelector('[data-testid="cash-delta"]');

describe('cash count length (redesign G1)', () => {
  it('is 400 ms up to 200, 700 ms above, scaled in «Швидкі», none in «Менше руху» and «Без анімацій»', () => {
    expect(cashCountMs(150, 'normal')).toBe(400);
    expect(cashCountMs(-500, 'normal')).toBe(700);
    expect(cashCountMs(150, 'fast')).toBeLessThan(400);
    expect(cashCountMs(150, 'reduced')).toBe(0);
    expect(cashCountMs(150, 'none')).toBe(0);
    expect(cashCountMs(0, 'normal')).toBe(0);
  });
});

describe('the HUD cash counter (redesign G1)', () => {
  it('keeps only the number in the cash and floats a signed delta beside it', () => {
    render(1000, 'normal');
    expect(delta()).toBeNull();
    render(850, 'normal');
    // No motion clock frames here (no wake): the value shows at once.
    expect(digits()).toBe('850');
    expect(host.querySelector('[data-testid="cash"]')?.textContent).toMatch(
      /^\d[\d\s\u00a0\u202f]*$/,
    );
    expect(delta()?.textContent).toMatch(/150/);
    expect(delta()?.classList.contains('minus')).toBe(true);
    expect(delta()?.getAttribute('aria-hidden')).toBe('true');
    act(() => vi.advanceTimersByTime(CASH_DELTA_MS));
    expect(delta()).toBeNull();
  });

  it("keeps the board's moment: coins move the number, the board's end shows the rest", () => {
    const feed = createMoneyFeed();
    render(1000, 'normal', feed);
    act(() => feed.busy(true));
    render(1030, 'normal', feed);
    expect(digits()).toBe('1000');
    act(() => feed.landed(1, 30));
    expect(digits()).toBe('1030');
    expect(delta()?.classList.contains('plus')).toBe(true);
    render(840, 'normal', feed);
    act(() => feed.paid(1, 190));
    expect(digits()).toBe('840');
    render(700, 'normal', feed);
    expect(digits()).toBe('840');
    act(() => feed.busy(false));
    expect(digits()).toBe('700');
    expect(delta()?.textContent).toMatch(/140/);
  });

  it('catches up quietly with a state the board never plays (a rejoin)', () => {
    const feed = createMoneyFeed();
    render(1000, 'normal', feed);
    render(1200, 'normal', feed);
    expect(digits()).toBe('1000');
    act(() => vi.advanceTimersByTime(CASH_WAIT_MS));
    expect(digits()).toBe('1200');
    expect(delta()).toBeNull();
  });

  it('waits for the board that starts right after the state', () => {
    const feed = createMoneyFeed();
    render(1000, 'normal', feed);
    render(1200, 'normal', feed);
    act(() => feed.busy(true));
    act(() => vi.advanceTimersByTime(CASH_WAIT_MS * 2));
    expect(digits()).toBe('1000');
    act(() => feed.landed(1, 200));
    expect(digits()).toBe('1200');
  });

  it('shows arriving money at once in «Без анімацій»', () => {
    const feed = createMoneyFeed();
    render(1000, 'none', feed);
    render(1200, 'none', feed);
    expect(digits()).toBe('1200');
  });
});
