// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MotionMode } from '../motion/timing.ts';
import { exitMs, holdCapMs, useBoardHold, type Held } from './boardHold.ts';
import { createMoneyFeed, type MoneyFeed } from './moneyFeed.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let seen: Held<string>;

function Probe({ value, feed, mode }: { value: string; feed: MoneyFeed; mode: MotionMode }) {
  seen = useBoardHold(value, feed, mode);
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const render = (value: string, feed: MoneyFeed, mode: MotionMode = 'normal'): void =>
  act(() => root.render(<Probe value={value} feed={feed} mode={mode} />));

describe('the hold cap (round 2 fix C1)', () => {
  it('covers a roll and the longest hop, is shorter in «Швидкі» and nothing in «Без анімацій»', () => {
    expect(holdCapMs('normal')).toBeGreaterThanOrEqual(900 + 1500);
    expect(holdCapMs('fast')).toBeLessThan(holdCapMs('normal'));
    // «Менше руху» has no hops, but the move still fades in.
    expect(holdCapMs('reduced')).toBeGreaterThan(400);
    expect(holdCapMs('none')).toBe(0);
  });
});

describe('the shown picture waits for the board (round 2 fix C1)', () => {
  it('shows a new value at once while the board rests', () => {
    const feed = createMoneyFeed();
    render('roll', feed);
    render('buy', feed);
    expect(seen).toMatchObject({ shown: 'buy', stale: false });
  });

  it('keeps the old value, stale, while the board plays, and shows the new one when it rests', () => {
    const feed = createMoneyFeed();
    render('roll', feed);
    act(() => feed.busy(true));
    render('buy', feed);
    expect(seen).toMatchObject({ shown: 'roll', stale: true });
    render('end', feed);
    expect(seen).toMatchObject({ shown: 'roll', stale: true });
    act(() => feed.busy(false));
    // Game feel M7: the held picture goes out first (140 ms), then the newest shows.
    expect(seen).toEqual({ shown: 'roll', stale: true, leaving: true });
    act(() => vi.advanceTimersByTime(exitMs('normal')));
    expect(seen).toEqual({ shown: 'end', stale: false, leaving: false });
  });

  it('gives way after the cap when the board never rests (a hidden tab)', () => {
    const feed = createMoneyFeed();
    render('roll', feed);
    act(() => feed.busy(true));
    render('buy', feed);
    act(() => vi.advanceTimersByTime(holdCapMs('normal') - 1));
    expect(seen.shown).toBe('roll');
    act(() => vi.advanceTimersByTime(1));
    act(() => vi.advanceTimersByTime(exitMs('normal')));
    expect(seen).toMatchObject({ shown: 'buy', stale: false });
    // Still playing: a later value waits again, for its own cap (a bot's next roll).
    render('end', feed);
    expect(seen).toMatchObject({ shown: 'buy', stale: true });
    act(() => vi.advanceTimersByTime(holdCapMs('normal')));
    act(() => vi.advanceTimersByTime(exitMs('normal')));
    expect(seen).toMatchObject({ shown: 'end', stale: false });
    act(() => feed.busy(false));
    act(() => feed.busy(true));
    render('roll again', feed);
    expect(seen).toMatchObject({ shown: 'end', stale: true });
  });

  it('counts the cap from the start of the wait: states that keep coming do not hold the picture for good', () => {
    const feed = createMoneyFeed();
    render('roll', feed);
    act(() => feed.busy(true));
    render('moved', feed);
    act(() => vi.advanceTimersByTime(holdCapMs('normal') - 100));
    render('buy', feed);
    act(() => vi.advanceTimersByTime(100));
    expect(seen.leaving).toBe(true);
    // A state during the fade does not restart it either.
    act(() => vi.advanceTimersByTime(exitMs('normal') - 1));
    render('buy, timers', feed);
    act(() => vi.advanceTimersByTime(1));
    expect(seen).toMatchObject({ shown: 'buy, timers', stale: false });
  });

  it('goes out without a fade in «Менше руху» and «Без анімацій»', () => {
    expect(exitMs('fast')).toBeLessThan(exitMs('normal'));
    expect(exitMs('reduced')).toBe(0);
    expect(exitMs('none')).toBe(0);
    const feed = createMoneyFeed();
    render('roll', feed, 'reduced');
    act(() => feed.busy(true));
    render('buy', feed, 'reduced');
    expect(seen.stale).toBe(true);
    act(() => feed.busy(false));
    expect(seen).toEqual({ shown: 'buy', stale: false, leaving: false });
  });

  it('does not wait in «Без анімацій»', () => {
    const feed = createMoneyFeed();
    render('roll', feed, 'none');
    act(() => feed.busy(true));
    render('buy', feed, 'none');
    expect(seen).toMatchObject({ shown: 'buy', stale: false });
  });

  it('does not wait on a board that plays when nothing new came (a camera move)', () => {
    const feed = createMoneyFeed();
    render('end', feed);
    act(() => feed.busy(true));
    render('end', feed);
    expect(seen).toMatchObject({ shown: 'end', stale: false });
  });
});
