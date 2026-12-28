// @vitest-environment jsdom
/**
 * Spec §25 З800: the game offers to install itself where the browser can, once, and never in the installed game, in
 * the app shells or in a messenger's browser; Safari on iPhone gets the steps.
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analytics } from '../analytics/instance.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { InstallSetting } from '../settings/InstallSetting.tsx';
import { ASKED_KEY } from './ask.ts';
import { INSTALL_ANSWERED_KEY, installWay, listenInstall } from './install.ts';
import { InstallCard } from './InstallCard.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const SAFARI = `${IOS} Version/26.0 Mobile/15E148 Safari/604.1`;
const ANDROID =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

let standalone = false;
let nudges = true;
let guest = false;
const setUa = (ua: string): void => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
};

function offer(outcome: 'accepted' | 'dismissed' = 'dismissed') {
  const prompt = vi.fn(async () => undefined);
  const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt,
    userChoice: Promise.resolve({ outcome }),
  });
  act(() => void window.dispatchEvent(e));
  return { prompt, e };
}

listenInstall();

describe('install the game from the browser (З800)', () => {
  let host: HTMLDivElement;
  let root: Root;
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) await act(() => new Promise<void>((r) => setTimeout(r, 0)));
  };
  const render = async (el: ReactNode): Promise<void> => {
    act(() => root.render(<I18nProvider locale="uk">{el}</I18nProvider>));
    await flush();
  };
  const q = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);
  const tap = async (id: string): Promise<void> => {
    act(() => q(id)?.click());
    await flush();
  };

  beforeEach(() => {
    standalone = false;
    nudges = true;
    guest = false;
    localStorage.setItem('rollisle.session', 'tok');
    vi.spyOn(analytics(), 'consent').mockReturnValue('declined');
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: standalone })),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (url) =>
        String(url).endsWith('/api/me')
          ? Response.json({ policy: { nudges } })
          : Response.json({ user: { id: 'u', isAnonymous: guest }, session: {} }),
      ),
    );
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    act(() => void window.dispatchEvent(new Event('appinstalled')));
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('keeps the browser banner back and opens its dialog from the button, once', async () => {
    setUa(ANDROID);
    await render(<InstallCard />);
    expect(q('install-card')).toBeNull();
    const { prompt, e } = offer();
    expect(e.defaultPrevented).toBe(true);
    await flush();
    expect(q('install-card')?.textContent).toContain('Додати Rollisle на екран?');
    expect(prompt).not.toHaveBeenCalled();
    await tap('install-add');
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(q('install-card')).toBeNull();
    // The browser offers again (another visit): the answer is remembered.
    offer();
    await flush();
    expect(q('install-card')).toBeNull();
  });

  it('«Не зараз» is remembered; Settings keep the button', async () => {
    setUa(ANDROID);
    const { prompt } = offer();
    await render(<InstallCard />);
    await tap('install-later');
    expect(localStorage.getItem(INSTALL_ANSWERED_KEY)).toBe('1');
    await render(<InstallCard key="again" />);
    expect(q('install-card')).toBeNull();
    await render(<InstallSetting />);
    await tap('install-setting');
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(q('install-setting')).toBeNull();
  });

  it('waits while hidden, while the consent question is open, and for 13–17 never comes', async () => {
    setUa(ANDROID);
    offer();
    await render(<InstallCard hidden />);
    expect(q('install-card')).toBeNull();
    vi.mocked(analytics().consent).mockReturnValue('pending');
    await render(<InstallCard key="b" />);
    expect(q('install-card')).toBeNull();
    vi.mocked(analytics().consent).mockReturnValue('declined');
    nudges = false;
    await render(<InstallCard key="c" />);
    expect(q('install-card')).toBeNull();
  });

  it('installed from the browser menu: the offer goes away', async () => {
    setUa(ANDROID);
    offer();
    await render(<InstallCard />);
    expect(q('install-card')).not.toBeNull();
    act(() => void window.dispatchEvent(new Event('appinstalled')));
    expect(q('install-card')).toBeNull();
    expect(installWay()).toBeNull();
  });

  it('Safari on iPhone: the two steps; a guest reads about the sign-in first', async () => {
    setUa(SAFARI);
    guest = true;
    await render(<InstallCard />);
    await tap('install-add');
    const steps = q('install-steps');
    // Remembered before the steps close: the player may go straight to «Share».
    expect(localStorage.getItem(INSTALL_ANSWERED_KEY)).toBe('1');
    expect(steps?.querySelectorAll('li')).toHaveLength(2);
    expect(steps?.textContent).toContain("Спершу прив'яжи вхід у Профілі");
    await tap('install-steps-ok');
    expect(q('install-card')).toBeNull();
  });

  it('Safari on iPhone: the push card has shown the same steps, so the hub does not', async () => {
    setUa(SAFARI);
    localStorage.setItem(ASKED_KEY, '1');
    await render(<InstallCard />);
    expect(q('install-card')).toBeNull();
  });

  it('a copy at /b/<build>/ keeps the browser banner back and offers nothing', () => {
    vi.stubEnv('BASE_URL', '/b/1/');
    setUa(ANDROID);
    const { e } = offer();
    vi.unstubAllEnvs();
    expect(e.defaultPrevented).toBe(true);
    expect(installWay()).toBeNull();
  });

  it('a linked player on iPhone reads only the steps', async () => {
    setUa(SAFARI);
    await render(<InstallCard />);
    await tap('install-add');
    expect(q('install-steps')?.textContent).not.toContain('Спершу');
  });

  it('nothing in the installed game, the app shells, messengers and other iPhone browsers', () => {
    offer();
    setUa(`${ANDROID} RollisleApp/1.1`);
    expect(installWay()).toBeNull();
    setUa(`${ANDROID} Instagram 300.0`);
    expect(installWay()).toBeNull();
    setUa(ANDROID);
    expect(installWay()).toBe('prompt');
    standalone = true;
    expect(installWay()).toBeNull();
    act(() => void window.dispatchEvent(new Event('appinstalled')));
    setUa(SAFARI);
    expect(installWay()).toBeNull();
    standalone = false;
    expect(installWay()).toBe('steps');
    for (const other of [
      `${IOS} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`,
      `${IOS} FxiOS/140.0 Mobile/15E148 Safari/605.1.15`,
      `${IOS} Version/18.0 EdgiOS/140.0.0.0 Mobile/15E148 Safari/605.1.15`,
      `${IOS} Version/18.6 Mobile/15E148 Safari/604.1 Ddg/18.6`,
      `${IOS} Mobile/15E148`,
    ]) {
      setUa(other);
      expect(installWay(), other).toBeNull();
    }
  });
});
