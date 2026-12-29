// @vitest-environment jsdom
/** Spec §25 З1032: on an iPhone the hub gives the page its water; a hub screen that fills the phone does not. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TOKENS } from '../app/endpoint.ts';
import { resetStoragesForTest } from '../app/storage.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Home } from './Home.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  resetStoragesForTest(null, null);
  vi.stubGlobal('CSS', { supports: (p: string) => p === '-webkit-touch-callout' });
  vi.stubGlobal('innerWidth', 390);
  vi.stubGlobal('innerHeight', 844);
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

it('the hub: its water; «Налаштування»: the page as it is', async () => {
  await act(async () =>
    root.render(
      <I18nProvider locale="uk">
        <Home
          notice={null}
          busy={false}
          onCreate={() => undefined}
          onJoin={() => undefined}
          onSolo={() => undefined}
          onChallenge={() => undefined}
          onDevice={() => undefined}
        />
      </I18nProvider>,
    ),
  );
  expect(document.body.style.backgroundColor).toBe('var(--hub-water-ua)');
  await act(async () => host.querySelector<HTMLElement>('[data-testid="open-settings"]')?.click());
  expect(document.body.style.backgroundColor).toBe('');
});
