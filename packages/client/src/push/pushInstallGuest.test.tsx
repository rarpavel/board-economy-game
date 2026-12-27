// @vitest-environment jsdom
/**
 * Retention audit r3 M4 (З268): the Home Screen app on iPhone keeps its own storage, so a guest reads «link a sign-in
 * first» before the install steps; a player with a linked sign-in sees the steps as before.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { AGE_KEY } from './ask.ts';
import { PushAsk } from './PushAsk.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';

describe('push card on iPhone Safari (r3 M4)', () => {
  let host: HTMLDivElement;
  let root: Root;
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) await act(() => new Promise<void>((r) => setTimeout(r, 0)));
  };
  beforeEach(() => {
    localStorage.setItem('rollisle.session', 'tok');
    localStorage.setItem(AGE_KEY, 'adult');
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false })),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (url) =>
        String(url).endsWith('/api/push/key')
          ? Response.json({ publicKey: 'B'.repeat(87) })
          : Response.json({ friends: true, weekly: true, yourTurn: true, subscribed: false }),
      ),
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
    localStorage.clear();
  });
  const show = async (guest: boolean | null): Promise<string | null | undefined> => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <PushAsk withFriend isGuest={async () => guest} />
        </I18nProvider>,
      ),
    );
    await flush();
    return host.querySelector('[data-testid="push-ask-install"]')?.textContent;
  };

  it('a guest is told to link a sign-in first, the steps stay', async () => {
    expect(await show(true)).toBe(
      "Щоб сповіщення приходили на iPhone, додай Rollisle на початковий екран. Але спершу прив'яжи вхід у Профілі: застосунок з початкового екрана може почати з нового гравця, а вхід поверне твій рівень і друзів",
    );
    expect(host.querySelectorAll('.push-steps li')).toHaveLength(2);
  });

  it('a linked player sees the install line as before', async () => {
    expect(await show(false)).toBe(
      'Щоб сповіщення приходили на iPhone, додай Rollisle на початковий екран',
    );
  });

  it('an unknown session is not called a guest', async () => {
    expect(await show(null)).toBe(
      'Щоб сповіщення приходили на iPhone, додай Rollisle на початковий екран',
    );
  });
});
