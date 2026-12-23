// @vitest-environment jsdom
/**
 * Scenario audit r1 group 1 L-4: on a desktop a panel over the hub makes the hub inert, so the guest banner there
 * cannot be pressed. It hides while covered and comes back when the panel closes (its 3-day window is not spent again).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { AccountApi } from '../net/account.ts';
import { GuestBanner } from './GuestBanner.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  localStorage.clear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await act(() => new Promise<void>((r) => setTimeout(r, 0)));
};

describe('guest banner under a panel', () => {
  it('hides while covered and shows again after', async () => {
    const api = { isGuest: async () => true } as unknown as AccountApi;
    const render = (covered: boolean): void =>
      act(() =>
        root.render(
          <I18nProvider locale="uk">
            <GuestBanner
              api={api}
              policy={async () => null}
              covered={covered}
              onOpen={() => undefined}
            />
          </I18nProvider>,
        ),
      );
    render(false);
    await flush();
    const banner = (): Element | null => host.querySelector('[data-testid="guest-banner"]');
    expect(banner()).not.toBeNull();
    render(true);
    expect(banner()).toBeNull();
    render(false);
    expect(banner()).not.toBeNull();
  });
});
