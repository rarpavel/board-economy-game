// @vitest-environment jsdom
/**
 * Network audit r2 N4: «Повернутися в партію» shows up once the network or the server is back, without a reload, and
 * an out-of-date «Немає зв'язку» is dropped once the server answers.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { askMyMatch, UNREACHABLE } from '../net/myMatch.ts';
import { ReturnBanner } from './ReturnBanner.tsx';

const ID = '00000000-0000-4000-8000-000000000001';
const found = (): Promise<Response> =>
  Promise.resolve(new Response(JSON.stringify({ matchId: ID }), { status: 200 }));
const offline = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));

describe('askMyMatch', () => {
  it('tells no answer apart from no match', async () => {
    expect(await askMyMatch('http://x', 't', offline)).toBe(UNREACHABLE);
    expect(
      await askMyMatch('http://x', 't', () => Promise.resolve(new Response('', { status: 502 }))),
    ).toBe(UNREACHABLE);
    expect(
      await askMyMatch('http://x', 't', () =>
        Promise.resolve(new Response(JSON.stringify({ matchId: null }), { status: 200 })),
      ),
    ).toBeNull();
    expect(await askMyMatch('http://x', 't', found)).toBe(ID);
  });
});

describe('ReturnBanner after a long outage', () => {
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

  const render = async (
    fetchFn: typeof fetch,
    onReachable: () => void,
    retryMs = 60_000,
  ): Promise<void> => {
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <ReturnBanner
            busy={false}
            onReturn={() => undefined}
            onReachable={onReachable}
            fetchFn={fetchFn}
            retryMs={retryMs}
          />
        </I18nProvider>,
      ),
    );
  };
  const card = (): Element | null => host.querySelector('[data-testid=return-match]');

  it('asks again when the network comes back', async () => {
    let up = false;
    const reachable = vi.fn();
    await render((() => (up ? found() : offline())) as typeof fetch, reachable);
    expect(card()).toBeNull();
    expect(reachable).not.toHaveBeenCalled();
    up = true;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(card()).not.toBeNull();
    expect(reachable).toHaveBeenCalled();
  });

  it('asks again later while the server gives no answer', async () => {
    let up = false;
    const reachable = vi.fn();
    await render((() => (up ? found() : offline())) as typeof fetch, reachable, 20);
    expect(card()).toBeNull();
    up = true;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });
    expect(card()).not.toBeNull();
    expect(reachable).toHaveBeenCalled();
  });

  it('stops asking once the hub is gone, even with a question in flight', async () => {
    let answer: (() => void) | null = null;
    const fetchFn = vi.fn(
      () =>
        new Promise<Response>((_, reject) => {
          answer = () => reject(new TypeError('Failed to fetch'));
        }),
    );
    const reachable = vi.fn();
    await render(fetchFn as unknown as typeof fetch, reachable, 10);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    root = createRoot(host);
    await act(async () => {
      answer?.();
      await new Promise((r) => setTimeout(r, 60));
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(reachable).not.toHaveBeenCalled();
  });
});
