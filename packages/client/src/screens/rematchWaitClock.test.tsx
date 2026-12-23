// @vitest-environment jsdom
/**
 * Scenario audit r1 group 4 M8: the friend waiting for a «Реванш разом» sees how far the match has come, and hears
 * the rematch start.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { rematchStatus } from '../net/invite.ts';
import { REMATCH_POLL_MS, RematchWait } from './RematchWait.tsx';

const play = vi.fn();
vi.mock('../audio/engine.ts', async (orig) => ({
  ...(await orig<typeof import('../audio/engine.ts')>()),
  audio: () => ({ play }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('rematchStatus with the clock', () => {
  const answer = (body: unknown) => vi.fn<typeof fetch>(async () => Response.json(body));
  it('keeps a valid clock, drops a broken one', async () => {
    expect(
      await rematchStatus(
        '',
        't',
        'AbCd123456',
        false,
        answer({ status: 'waiting', clockMs: 754_000, limitMs: 1_200_000 }),
      ),
    ).toEqual({ status: 'waiting', clockMs: 754_000, limitMs: 1_200_000 });
    expect(
      await rematchStatus(
        '',
        't',
        'AbCd123456',
        false,
        answer({ status: 'waiting', clockMs: -1, limitMs: 'x' }),
      ),
    ).toEqual({ status: 'waiting' });
  });
});

describe('RematchWait shows the clock and sounds when ready', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.setItem('rollisle.session', 'tok');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    play.mockClear();
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    localStorage.clear();
    vi.useRealTimers();
  });

  it('«Годинник їхньої партії: 12:34 з 20:00», then a cue and the join', async () => {
    const answers = [
      { status: 'waiting', clockMs: 754_000, limitMs: 1_200_000 },
      { status: 'ready', roomId: 'r_9' },
    ];
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json(answers.shift()));
    const onReady = vi.fn();
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <RematchWait
            invite="AbCd123456"
            onReady={onReady}
            onGone={() => {}}
            onHub={() => {}}
            fetchFn={fetchFn}
          />
        </I18nProvider>,
      ),
    );
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(host.querySelector('[data-testid="rematch-wait-clock"]')?.textContent).toBe(
      'Годинник їхньої партії: 12:34 з 20:00',
    );
    expect(play).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTimeAsync(REMATCH_POLL_MS));
    expect(onReady).toHaveBeenCalledWith('r_9');
    expect(play).toHaveBeenCalledWith('sfx.island.join');
  });
});
