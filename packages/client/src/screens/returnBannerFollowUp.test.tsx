// @vitest-environment jsdom
/**
 * Backlog D09 (spec §25 З454): the hub came up because the match's server stopped answering (its slot down for half a
 * minute). The match comes back there a little later, so the card asks again while the answer is «no match»; a hub
 * opened any other way asks once, as before.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ReturnBanner } from './ReturnBanner.tsx';

const ID = '11111111-2222-4333-8444-555555555555';

describe('ReturnBanner after a lost match (backlog D09)', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    vi.spyOn(TOKENS, 'get').mockResolvedValue('tok');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });

  /** «No match» for the first `misses` asks, then the match. */
  const comesBack = (misses: number) => {
    let n = 0;
    return vi.fn(() => {
      n += 1;
      const body = n > misses ? { matchId: ID } : { matchId: null };
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    });
  };
  const render = async (fetchFn: typeof fetch, followUp: boolean): Promise<void> => {
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <ReturnBanner
            busy={false}
            onReturn={() => undefined}
            fetchFn={fetchFn}
            retryMs={20}
            followUp={followUp}
          />
        </I18nProvider>,
      ),
    );
  };
  const wait = (ms: number): Promise<void> =>
    act(async () => {
      await new Promise((r) => setTimeout(r, ms));
    });
  const card = (): Element | null => host.querySelector('[data-testid=return-match]');

  it('asks again until the match is back, then shows the card and stops', async () => {
    const fetchFn = comesBack(3);
    await render(fetchFn as unknown as typeof fetch, true);
    expect(card()).toBeNull();
    await wait(150);
    expect(card()).not.toBeNull();
    const asked = fetchFn.mock.calls.length;
    expect(asked).toBe(4);
    await wait(80);
    expect(fetchFn.mock.calls.length).toBe(asked);
  });

  it('a hub not opened by a lost match asks once', async () => {
    const fetchFn = comesBack(1);
    await render(fetchFn as unknown as typeof fetch, false);
    await wait(120);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(card()).toBeNull();
  });

  it('stops asking once the follow-up time is over', async () => {
    const start = Date.now();
    const now = vi.spyOn(Date, 'now').mockReturnValue(start);
    const fetchFn = comesBack(1_000);
    await render(fetchFn as unknown as typeof fetch, true);
    await wait(50);
    const asked = fetchFn.mock.calls.length;
    expect(asked).toBeGreaterThan(1);
    now.mockReturnValue(start + 181_000);
    await wait(50);
    const after = fetchFn.mock.calls.length;
    await wait(80);
    expect(fetchFn.mock.calls.length).toBe(after);
  });

  it('a hub already up that learns of the lost match later (a reload, a tap) starts asking', async () => {
    const fetchFn = comesBack(3);
    await render(fetchFn as unknown as typeof fetch, false);
    await wait(60);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    await render(fetchFn as unknown as typeof fetch, true);
    await wait(150);
    expect(card()).not.toBeNull();
  });

  /** Backlog D09 (З457): «still held elsewhere» for the first `misses` asks, then `last`. */
  const heldThen = (misses: number, last: unknown) => {
    let n = 0;
    return vi.fn(() => {
      n += 1;
      const body = n > misses ? last : { matchId: null, pending: true };
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    });
  };

  it('a hub opened from scratch asks again while the server says the match is held elsewhere', async () => {
    const fetchFn = heldThen(3, { matchId: ID });
    await render(fetchFn as unknown as typeof fetch, false);
    await wait(150);
    expect(card()).not.toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(4);
  });

  it('a held match that is gone stops the asking and tells the hub once (C09)', async () => {
    const fetchFn = heldThen(2, { matchId: null });
    const onGone = vi.fn();
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <ReturnBanner
            busy={false}
            onReturn={() => undefined}
            fetchFn={fetchFn as unknown as typeof fetch}
            retryMs={20}
            onGone={onGone}
          />
        </I18nProvider>,
      ),
    );
    await wait(150);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(onGone).toHaveBeenCalledTimes(1);
    expect(card()).toBeNull();
  });
});
