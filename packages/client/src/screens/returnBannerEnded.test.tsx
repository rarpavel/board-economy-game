// @vitest-environment jsdom
/**
 * Scenario audit r5 group 3 H-1 (З386): a match that ends while the player stands on the hub takes «Повернутися в
 * партію» away: a tap that did not get into the room asks the server again at once, and a shown card asks again
 * from time to time.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ReturnBanner } from './ReturnBanner.tsx';

const ID = '00000000-0000-4000-8000-000000000001';
const answer = (matchId: string | null): Response =>
  new Response(JSON.stringify({ matchId }), { status: 200 });

describe('ReturnBanner after the match ended', () => {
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

  const card = (): Element | null => host.querySelector('[data-testid=return-match]');
  const wait = (ms: number): Promise<void> =>
    act(async () => {
      await new Promise((r) => setTimeout(r, ms));
    });
  const render = (props: {
    fetchFn: typeof fetch;
    busy: boolean;
    onReturn?: (id: string) => void;
    onReturnFailed?: () => void;
    pollMs?: number;
  }): Promise<void> =>
    act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <ReturnBanner
            busy={props.busy}
            onReturn={props.onReturn ?? (() => undefined)}
            {...(props.onReturnFailed === undefined
              ? {}
              : { onReturnFailed: props.onReturnFailed })}
            fetchFn={props.fetchFn}
            retryMs={60_000}
            pollMs={props.pollMs ?? 60_000}
          />
        </I18nProvider>,
      ),
    );

  it('a tap that ends back on the hub asks again, and the ended match takes the card away', async () => {
    const answers = [answer(ID), answer(null)];
    const fetchFn = vi.fn(async () => answers.shift() ?? answer(null));
    const onReturn = vi.fn();
    const failed = vi.fn();
    await render({
      fetchFn: fetchFn as typeof fetch,
      busy: false,
      onReturn,
      onReturnFailed: failed,
    });
    expect(card()).not.toBeNull();
    act(() => (card()?.querySelector('button') as HTMLButtonElement).click());
    expect(onReturn).toHaveBeenCalledWith(ID);
    // The app joins (busy), the room is gone, the hub is back (not busy).
    await render({
      fetchFn: fetchFn as typeof fetch,
      busy: true,
      onReturn,
      onReturnFailed: failed,
    });
    await render({
      fetchFn: fetchFn as typeof fetch,
      busy: false,
      onReturn,
      onReturnFailed: failed,
    });
    await wait(0);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(card()).toBeNull();
  });

  it('a busy hub that was not the card’s tap asks nothing more', async () => {
    const fetchFn = vi.fn(async () => answer(ID));
    const failed = vi.fn();
    await render({ fetchFn: fetchFn as typeof fetch, busy: false, onReturnFailed: failed });
    await render({ fetchFn: fetchFn as typeof fetch, busy: true, onReturnFailed: failed });
    await render({ fetchFn: fetchFn as typeof fetch, busy: false, onReturnFailed: failed });
    await wait(0);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(failed).not.toHaveBeenCalled();
  });

  it('a shown card asks again from time to time and goes once the match is over', async () => {
    const answers = [answer(ID), answer(ID), answer(null)];
    const fetchFn = vi.fn(async () => answers.shift() ?? answer(null));
    await render({ fetchFn: fetchFn as typeof fetch, busy: false, pollMs: 20 });
    expect(card()).not.toBeNull();
    await wait(90);
    expect(fetchFn.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(card()).toBeNull();
  });
});
