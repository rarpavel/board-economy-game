// @vitest-environment jsdom
/**
 * Backlog D09 rest (spec §25 З457): a hub opened from scratch while another slot still holds the match («pending») asks
 * again; once the held match is gone, it stops and tells the hub (C09, З456).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ReturnBanner } from './ReturnBanner.tsx';

const ID = '11111111-2222-4333-8444-555555555555';

describe('ReturnBanner while the match is held elsewhere (backlog D09, З457)', () => {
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
