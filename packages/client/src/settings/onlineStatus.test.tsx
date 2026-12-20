// @vitest-environment jsdom
/**
 * #110 decision 6 and spec 121 decisions 5, 6: «Показувати, що я в мережі» in Settings (absent for 13–17), and no hub
 * guest banner for 13–17 (a nudge).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GuestBanner } from '../account/GuestBanner.tsx';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { AccountApi } from '../net/account.ts';
import { loadPolicy, showOnline } from '../net/me.ts';
import { OnlineStatusSetting } from './OnlineStatusSetting.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tokens = { get: async (): Promise<string | null> => 'tok' };
const ADULT = { nudges: true, onlineStatus: 'user' };
const MINOR = { nudges: false, onlineStatus: 'off-locked' };

describe('policy and status API', () => {
  it('reads the flags; anything unknown is the adult value', async () => {
    const answer = (body: unknown) => async () => Response.json(body);
    expect(await loadPolicy('https://s', tokens, answer({ policy: MINOR }))).toEqual({
      nudges: false,
      onlineLocked: true,
    });
    expect(await loadPolicy('https://s', tokens, answer({ policy: {} }))).toEqual({
      nudges: true,
      onlineLocked: false,
    });
    expect(await loadPolicy('https://s', tokens, answer({}))).toBeNull();
    expect(await loadPolicy('https://s', { get: async () => null }, answer({}))).toBeNull();
  });

  it('GET and PUT show-online', async () => {
    const f = vi.fn<typeof fetch>(async () => Response.json({ show: false }));
    expect(await showOnline('https://s', tokens, undefined, f)).toBe(false);
    expect(f.mock.calls[0]?.[0]).toBe('https://s/api/profile/show-online');
    await showOnline('https://s', tokens, true, f);
    expect(f.mock.calls[1]?.[1]?.method).toBe('PUT');
    expect(JSON.parse(String(f.mock.calls[1]?.[1]?.body))).toEqual({ show: true });
    const refused = async () => Response.json({ error: 'minor' }, { status: 409 });
    expect(await showOnline('https://s', tokens, true, refused)).toBeNull();
  });
});

describe('Settings and the hub banner', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('rollisle.session', 'tok');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    localStorage.clear();
  });
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 8; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
  };
  const server = (policy: unknown) => {
    let show = true;
    return vi.fn<typeof fetch>(async (url, init) => {
      if (String(url).endsWith('/api/me')) return Response.json({ policy });
      if (init?.method === 'PUT') show = (JSON.parse(String(init.body)) as { show: boolean }).show;
      return Response.json({ show });
    });
  };
  const setting = () => host.querySelector<HTMLInputElement>('[data-testid=online-setting] input');

  it('an adult sees the switch and turns it off', async () => {
    const f = server(ADULT);
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <OnlineStatusSetting fetchFn={f} />
        </I18nProvider>,
      ),
    );
    await flush();
    expect(host.querySelector('[data-testid=online-setting]')?.textContent).toContain(
      'Показувати, що я в мережі',
    );
    expect(setting()?.checked).toBe(true);
    act(() => setting()?.click());
    await flush();
    expect(setting()?.checked).toBe(false);
    expect(f.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true);
  });

  it('13–17: no row and no status request', async () => {
    const f = server(MINOR);
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <OnlineStatusSetting fetchFn={f} />
        </I18nProvider>,
      ),
    );
    await flush();
    expect(host.querySelector('[data-testid=online-setting]')).toBeNull();
    expect(f.mock.calls.every(([url]) => String(url).endsWith('/api/me'))).toBe(true);
  });

  it('13–17: no guest banner on the hub', async () => {
    const api = { isGuest: async () => true } as unknown as AccountApi;
    const render = async (nudges: boolean): Promise<void> => {
      act(() =>
        root.render(
          <I18nProvider locale="uk">
            <GuestBanner
              key={String(nudges)}
              api={api}
              onOpen={() => undefined}
              policy={async () => ({ nudges, onlineLocked: !nudges })}
            />
          </I18nProvider>,
        ),
      );
      await flush();
    };
    await render(false);
    expect(host.querySelector('[data-testid=guest-banner]')).toBeNull();
    // Not counted as shown: the 3-day clock does not start.
    expect(localStorage.getItem('rl.guestBannerAt')).toBeNull();
    await render(true);
    expect(host.querySelector('[data-testid=guest-banner]')).not.toBeNull();
  });
});
