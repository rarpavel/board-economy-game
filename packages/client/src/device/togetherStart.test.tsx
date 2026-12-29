// @vitest-environment jsdom
/** Spec §25 З1000: the way in to a match of several people on one device: the hub's card, the form, the saved match. */
import { ENGINE_VERSION } from '@rollisle/engine';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOKENS } from '../app/endpoint.ts';
import { deviceStorage, resetStoragesForTest } from '../app/storage.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { DeviceSetup } from './deviceLink.ts';
import { DEVICE_MATCH_KEY } from './deviceMatch.ts';
import { TOGETHER_NAMES_KEY, TogetherForm } from './TogetherForm.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  resetStoragesForTest(null, null);
  document.documentElement.dataset['motion'] = 'none';
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset['motion'];
});

const at = (id: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const all = (id: string): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`),
];
const show = (node: ReactNode): void =>
  act(() => root.render(<I18nProvider locale="uk">{node}</I18nProvider>));
const click = (el: HTMLElement | null | undefined): void => act(() => el?.click());

describe('the start', () => {
  const type = (el: HTMLElement | undefined, value: string): void =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, value);
      el?.dispatchEvent(new Event('input', { bubbles: true }));
    });

  it('an empty name becomes «Гравець N»; the typed ones are kept for next time', () => {
    const onStart = vi.fn<(s: DeviceSetup) => void>();
    show(<TogetherForm busy={false} onStart={onStart} />);
    type(all('together-name')[0], '  Оля ');
    click(at('together-start'));
    expect(onStart).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: 'together', names: ['Оля', 'Гравець 2'], bots: 0 }),
    );
    expect(JSON.parse(deviceStorage().getItem(TOGETHER_NAMES_KEY) ?? 'null')).toEqual(['Оля', '']);
  });

  it('two people of one name do not start: nobody could tell whose turn it is', () => {
    const onStart = vi.fn();
    show(<TogetherForm busy={false} onStart={onStart} />);
    type(all('together-name')[0], 'Оля');
    type(all('together-name')[1], 'оля');
    expect(at('together-same')).not.toBeNull();
    click(at('together-start'));
    expect(onStart).not.toHaveBeenCalled();
  });

  it('says there are no rewards before the start', () => {
    show(<TogetherForm busy={false} onStart={() => {}} />);
    expect(host.textContent).toMatch(/досвід|нагород/i);
  });
});

describe('the hub', () => {
  const hub = async (): Promise<void> => {
    vi.spyOn(TOKENS, 'get').mockResolvedValue(null);
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')));
    const { Home } = await import('../screens/Home.tsx');
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <Home
            notice={null}
            busy={false}
            onCreate={() => {}}
            onJoin={() => {}}
            onSolo={() => {}}
            onChallenge={() => {}}
            onDevice={() => {}}
            onReturn={() => {}}
          />
        </I18nProvider>,
      ),
    );
  };

  it('a saved match of several names them', async () => {
    deviceStorage().setItem(
      DEVICE_MATCH_KEY,
      JSON.stringify({
        v: 2,
        engine: ENGINE_VERSION,
        matchId: 'device-x',
        setup: { names: ['Оля', 'Ігор'] },
        state: { round: 7, status: 'playing' },
      }),
    );
    await hub();
    expect(document.body.textContent).toContain('Оля');
  });

  it('offers it below the main way to play and opens the form', async () => {
    vi.stubGlobal('innerWidth', 1366);
    vi.stubGlobal('innerHeight', 768);
    await hub();
    expect(at('play-together')).not.toBeNull();
    click(at('together-open'));
    await vi.waitFor(() => expect(at('together-start')).not.toBeNull());
  });
});
