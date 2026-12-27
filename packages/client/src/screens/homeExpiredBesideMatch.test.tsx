// @vitest-environment jsdom
/**
 * Scenario audit r7 group 3 L-1 (spec §25 З428): a friend dropped before «Старт», the match was played with a bot in
 * their place, and they came back after 32 min. The hub said «Кімната закрилася: за 30 хв партію так і не почали»
 * beside the card of that very match. Beside the return card (or the match's result) the notice steps aside.
 */
import { useEffect } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetStoragesForTest } from '../app/storage.ts';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';

const matchOn = vi.hoisted(() => ({ value: false }));
vi.mock('./ReturnBanner.tsx', () => ({
  ReturnBanner: ({ onShown }: { onShown?: (shown: boolean) => void }) => {
    useEffect(() => onShown?.(matchOn.value), [onShown]);
    return matchOn.value ? <p data-testid="return-card">match</p> : null;
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('«Кімната закрилася» beside the match it became (r7 g3 L-1)', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    resetStoragesForTest(null, null);
    vi.spyOn(TOKENS, 'get').mockResolvedValue(null);
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')));
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const render = async (): Promise<void> => {
    const { Home } = await import('./Home.tsx');
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <Home
            notice="expired"
            busy={false}
            onCreate={() => undefined}
            onJoin={() => undefined}
            onReturn={() => undefined}
          />
        </I18nProvider>,
      ),
    );
  };
  const notice = (): string =>
    [...host.querySelectorAll('[data-testid="notice"]')].map((n) => n.textContent).join(' ');

  it('no match of theirs: the room closed, as before', async () => {
    matchOn.value = false;
    await render();
    expect(notice()).toContain('Кімната закрилася');
  });

  it('their match goes on (the return card): no «партію так і не почали»', async () => {
    matchOn.value = true;
    await render();
    expect(host.querySelector('[data-testid="return-card"]')).not.toBeNull();
    expect(notice()).not.toContain('так і не почали');
  });
});
