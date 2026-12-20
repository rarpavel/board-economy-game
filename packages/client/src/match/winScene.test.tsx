// @vitest-environment jsdom
/**
 * UI redesign G5 (game-feel H4): the win sequence. Confetti only for the viewer's first place with motion on; the sound
 * starts with the place's pop (200 ms, ×0.6 in «Швидкі») or at once without motion; a tap ends the sequence.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audio } from '../audio/engine.ts';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { MotionMode } from '../motion/timing.ts';
import { Results } from './Results.tsx';
import type { RewardsLoader } from './rewards.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = {
  board: [{ kind: 'start' }],
  groups: {},
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  jailFine: 50,
  redeemFeeBp: 1000,
  upgradeSaleBp: 5000,
  groupRentMultiplier: 2,
} as unknown as Config;
const state = {
  status: 'finished',
  seats: [
    { seat: 0, cash: 300, jailPasses: 0, role: null, status: 'active' },
    { seat: 1, cash: 500, jailPasses: 0, role: null, status: 'active' },
  ],
  cells: [{ index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null }],
  result: { ranking: [1, 0] },
} as unknown as State;
const noRewards: RewardsLoader = async () => ({ progress: null, goals: null });

describe('results: the win sequence', () => {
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
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const render = (you: number, mode: MotionMode): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Results
            state={state}
            config={config}
            you={you}
            onLeave={() => {}}
            mode={mode}
            loadRewards={noRewards}
          />
        </I18nProvider>,
      ),
    );
  const results = (): HTMLElement | null => host.querySelector('[data-testid="results"]');
  const confetti = (): number => host.querySelectorAll('[data-testid="win-scene"] > i').length;

  it('a first place gets eight confetti pieces and the sequence; a second place no confetti', () => {
    render(1, 'normal');
    expect(confetti()).toBe(8);
    expect(results()?.dataset['sequence']).toBe('on');
    act(() => root.unmount());
    root = createRoot(host);
    render(0, 'normal');
    expect(confetti()).toBe(0);
    expect(results()?.dataset['sequence']).toBe('on');
  });

  it('«Менше руху» and «Без анімацій»: no sequence, no confetti', () => {
    render(1, 'reduced');
    expect(confetti()).toBe(0);
    expect(results()?.dataset['sequence']).toBeUndefined();
    render(1, 'none');
    expect(confetti()).toBe(0);
  });

  it('a tap ends the sequence and the confetti', () => {
    render(1, 'fast');
    expect(results()?.style.getPropertyValue('--seq-k')).toBe('0.6');
    act(() => results()?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    expect(results()?.dataset['sequence']).toBeUndefined();
    expect(confetti()).toBe(0);
  });

  it('the win sound starts with the pop; without motion at once', () => {
    const play = vi.spyOn(audio(), 'play').mockImplementation(() => {});
    render(1, 'normal');
    expect(play).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(200));
    expect(play).toHaveBeenCalledWith('sfx.win');
    act(() => root.unmount());
    root = createRoot(host);
    play.mockClear();
    render(0, 'none');
    expect(play).toHaveBeenCalledWith('sfx.lose');
  });
});
