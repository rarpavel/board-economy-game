// @vitest-environment jsdom
/**
 * Scenario audit r2 group 3 H-2: a hub that came up without the network asks again for the match that ended meanwhile
 * once the network comes back (or the hub's «Немає зв'язку» goes), without a reload.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetStoragesForTest } from '../app/storage.ts';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { joinedHere, markJoined } from '../net/lastResult.ts';
import { AwayResult } from './AwayResult.tsx';

const ID = '11111111-2222-4333-8444-555555555556';
const found = (): Promise<Response> =>
  Promise.resolve(
    new Response(JSON.stringify({ result: { matchId: ID, place: 3, xp: 150, levelTo: null } }), {
      status: 200,
    }),
  );
const offline = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));

describe('AwayResult after the network comes back', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    resetStoragesForTest(null, null);
    vi.spyOn(TOKENS, 'get').mockResolvedValue('tok');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    markJoined(ID);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });
  const render = async (fetchFn: typeof fetch, recheck: string | null = null): Promise<void> => {
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <AwayResult fetchFn={fetchFn} recheck={recheck} />
        </I18nProvider>,
      ),
    );
  };
  const card = (): Element | null => host.querySelector('[data-testid="away-result"]');
  const settle = (): Promise<void> =>
    act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

  it('asks again on «online»', async () => {
    let up = false;
    const fetchFn = (() => (up ? found() : offline())) as typeof fetch;
    await render(fetchFn);
    await settle();
    expect(card()).toBeNull();
    up = true;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await settle();
    expect(card()?.textContent).toContain('Поки тебе не було, партію завершено');
  });

  it('asks again when the hub notice goes', async () => {
    let up = false;
    const fetchFn = (() => (up ? found() : offline())) as typeof fetch;
    await render(fetchFn, 'network');
    await settle();
    expect(card()).toBeNull();
    up = true;
    await render(fetchFn, null);
    await settle();
    expect(card()?.textContent).toContain('3-тє місце');
  });

  it('knows a match played on this device', () => {
    expect(joinedHere(ID)).toBe(true);
    expect(joinedHere('11111111-2222-4333-8444-000000000000')).toBe(false);
  });
});
