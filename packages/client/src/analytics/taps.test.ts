// @vitest-environment jsdom
/** Plan «Аналітика гравців» (22.12): taps are counted by screen and test id and leave once, only with consent. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const track = vi.fn();
let consent = 'granted';
vi.mock('./instance.ts', () => ({ analytics: () => ({ track, consent: () => consent }) }));

const { cellTap, flushTaps, setScreen, startTaps, tapTarget } = await import('./taps.ts');

function button(testId: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.setAttribute('data-testid', testId);
  const inner = document.createElement('span');
  b.append(inner);
  document.body.append(b);
  return b;
}

describe('taps', () => {
  // One fake clock for the file: the minute timer starts once per page.
  beforeAll(() => vi.useFakeTimers());
  afterAll(() => vi.useRealTimers());
  beforeEach(() => {
    consent = 'granted';
    flushTaps();
    track.mockClear();
  });
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('takes the nearest test id and refuses ids that are not plain words', () => {
    const b = button('hub-play');
    expect(tapTarget(b.firstElementChild)).toBe('hub-play');
    expect(tapTarget(button('Olya'))).toBeNull();
    expect(tapTarget(button('seat-7f1c9a52'))).toBeNull();
    expect(tapTarget(document.body)).toBeNull();
  });

  it('sends one ui_tap per screen and target with the count, and a screen_view on change', () => {
    startTaps();
    setScreen('play');
    setScreen('play');
    const b = button('hub-play');
    b.click();
    (b.firstElementChild as HTMLElement).click();
    setScreen('skins');
    button('skins-buy').click();
    flushTaps();
    expect(track.mock.calls).toEqual([
      ['screen_view', { screen: 'play' }],
      ['screen_view', { screen: 'skins' }],
      ['ui_tap', { screen: 'play', target: 'hub-play', n: 2 }],
      ['ui_tap', { screen: 'skins', target: 'skins-buy', n: 1 }],
    ]);
    track.mockClear();
    flushTaps();
    expect(track).not.toHaveBeenCalled();
  });

  it('counts cells with the turn and sends them once a minute', () => {
    startTaps();
    cellTap(5, true);
    cellTap(5, true);
    cellTap(5, false);
    vi.advanceTimersByTime(60_000);
    expect(track.mock.calls).toEqual([
      ['cell_tap', { cell: 5, own_turn: true, n: 2 }],
      ['cell_tap', { cell: 5, own_turn: false, n: 1 }],
    ]);
  });

  it('keeps nothing from before consent, even when it comes before the flush', () => {
    startTaps();
    consent = 'pending';
    setScreen('league');
    cellTap(1, false);
    button('consent-yes').click();
    consent = 'granted';
    flushTaps();
    expect(track).not.toHaveBeenCalled();
  });
});
