// @vitest-environment jsdom
/**
 * Network audit r2 L4: a «Немає зв'язку» or «Сервер зараз не приймає нових ігор» notice that came while the hub was
 * already up (a failed create) is checked again a bit later, and dropped once the server answers.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ReturnBanner } from './ReturnBanner.tsx';

const none = (): Promise<Response> =>
  Promise.resolve(new Response(JSON.stringify({ matchId: null }), { status: 200 }));

describe('ReturnBanner after a notice on a hub that was up', () => {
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

  const render = async (fetchFn: typeof fetch, onReachable?: () => void): Promise<void> => {
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <ReturnBanner
            busy={false}
            onReturn={() => undefined}
            {...(onReachable === undefined ? {} : { onReachable })}
            fetchFn={fetchFn}
            retryMs={30}
          />
        </I18nProvider>,
      ),
    );
  };
  const wait = (ms: number): Promise<void> =>
    act(async () => {
      await new Promise((r) => setTimeout(r, ms));
    });

  it('asks again after the notice came and drops it once the server answers', async () => {
    const fetchFn = vi.fn(none);
    await render(fetchFn as typeof fetch);
    await wait(10);
    const asked = fetchFn.mock.calls.length;
    const reachable = vi.fn();
    await render(fetchFn as typeof fetch, reachable);
    // Not at once: the server gets a moment to come back.
    expect(reachable).not.toHaveBeenCalled();
    await wait(80);
    expect(fetchFn.mock.calls.length).toBeGreaterThan(asked);
    expect(reachable).toHaveBeenCalled();
  });

  it('keeps the notice while the server still fails', async () => {
    const reachable = vi.fn();
    const down = (): Promise<Response> => Promise.resolve(new Response('', { status: 500 }));
    await render(down as typeof fetch);
    await render(down as typeof fetch, reachable);
    await wait(100);
    expect(reachable).not.toHaveBeenCalled();
  });
});
