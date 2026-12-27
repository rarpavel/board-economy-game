// @vitest-environment jsdom
/** Retention audit r2 M6 (З264): after the first match «Проти ботів» lets the player pick the clock, like a friends room. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetStoragesForTest } from '../app/storage.ts';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { SoloOptions } from './playChoice.ts';

const newcomer = vi.hoisted(() => ({ value: false as boolean | null }));
vi.mock('./soloLimit.ts', async (orig) => ({
  ...(await orig<typeof import('./soloLimit.ts')>()),
  useNewcomer: () => newcomer.value,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('«Проти ботів»: the clock to pick (r2 M6)', () => {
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

  const render = async (onSolo: (seats: number, o: SoloOptions) => void): Promise<void> => {
    const { Home } = await import('./Home.tsx');
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <Home
            notice={null}
            busy={false}
            onCreate={() => undefined}
            onJoin={() => undefined}
            onSolo={onSolo}
          />
        </I18nProvider>,
      ),
    );
  };
  const bots = (): HTMLElement => host.querySelector('[data-testid="play-bots"]') as HTMLElement;
  const button = (name: string): HTMLButtonElement | undefined =>
    [...bots().querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-label') === name || b.textContent === name,
    );

  it('a player with a finished match picks 20 min, and the room gets it', async () => {
    newcomer.value = false;
    const onSolo = vi.fn<(seats: number, o: SoloOptions) => void>();
    await render(onSolo);
    const value = bots().querySelector('[data-testid="solo-limit-value"]');
    expect(value?.textContent).toContain('40');
    for (let i = 0; i < 4; i += 1) act(() => button('Годинник партії −')?.click());
    expect(value?.textContent).toContain('20');
    act(() => button('Почати з ботами')?.click());
    expect(onSolo).toHaveBeenCalledWith(4, expect.objectContaining({ limitMin: 20 }));
  });

  it('a newcomer has no clock to pick and keeps the room default', async () => {
    newcomer.value = true;
    const onSolo = vi.fn<(seats: number, o: SoloOptions) => void>();
    await render(onSolo);
    expect(bots().querySelector('[data-testid="solo-limit-value"]')).toBeNull();
    act(() => button('Почати з ботами')?.click());
    expect(onSolo.mock.calls[0]?.[1]).not.toHaveProperty('limitMin');
  });
});
