// @vitest-environment jsdom
/** Issue 120: push payload wording, the push API client and Settings → «Сповіщення». */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { PushApi, parsePushPrefs, pushKey } from '../net/push.ts';
import { NotificationsSetting } from '../settings/NotificationsSetting.tsx';
import { AGE_KEY, ASKED_KEY } from './ask.ts';
import { PushAsk } from './PushAsk.tsx';
import {
  noticeOf,
  parsePushPayload,
  parsePushTexts,
  PUSH_KINDS,
  type PushTexts,
} from './notice.ts';
import { keyBytes, pushTextsOf } from './worker.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const UK: PushTexts = pushTextsOf(createTranslator('uk'));

describe('push notice', () => {
  it('has exactly the three kinds of decision 4 (D77)', () => {
    expect([...PUSH_KINDS].sort()).toEqual(['friendInvite', 'rematch', 'weekly']);
  });

  it('words each kind in the stored language, with the nick or without it (D191)', () => {
    expect(UK.friendInvite).toBe('{nick} кличе грати');
    const n = (kind: string, nick: string | null, url = '/r/ABCD34') => {
      const p = parsePushPayload({ kind, nick, url });
      if (p === null) throw new Error('payload');
      return noticeOf(p, UK);
    };
    expect(n('friendInvite', 'Оля')).toEqual({
      title: 'Rollisle',
      body: 'Оля кличе грати',
      url: '/r/ABCD34',
      tag: 'friendInvite',
    });
    expect(n('friendInvite', null).body).toBe('Друг кличе грати');
    expect(n('rematch', '$& {nick}', '/c/AbCd123456').body).toBe('$& {nick} кличе в реванш');
    expect(n('rematch', null).body).toBe('Друг кличе в реванш');
    expect(n('weekly', null, '/').body).toBe('Тижневий підсумок ліги готовий');
    const en = pushTextsOf(createTranslator('en'));
    const p = parsePushPayload({ kind: 'friendInvite', nick: 'Olia', url: '/r/ABCD34' });
    expect(p && noticeOf(p, en).body).toBe('Olia invites you to play');
  });

  it('without stored texts shows the bare title', () => {
    const p = parsePushPayload({ kind: 'weekly', nick: null, url: '/' });
    expect(p && noticeOf(p, null)).toEqual({
      title: 'Rollisle',
      body: '',
      url: '/',
      tag: 'weekly',
    });
  });

  it('refuses unknown kinds and any URL that is not a path of this app', () => {
    expect(parsePushPayload({ kind: 'promo', nick: null, url: '/' })).toBeNull();
    for (const url of [
      'https://evil.example/',
      '//evil.example',
      '/\\evil',
      'javascript:alert(1)',
      5,
    ])
      expect(parsePushPayload({ kind: 'weekly', nick: null, url })).toBeNull();
    expect(parsePushPayload(null)).toBeNull();
    expect(parsePushTexts({ ...UK, weekly: 1 })).toBeNull();
    expect(parsePushTexts(JSON.parse(JSON.stringify(UK)))).toEqual(UK);
  });

  it('turns the base64url VAPID key into bytes', () => {
    expect([...keyBytes('AQID_-8')]).toEqual([1, 2, 3, 255, 239]);
  });
});

describe('push API', () => {
  const PREFS = { friends: true, weekly: false, yourTurn: true, subscribed: true };

  it('reads the key without a session; 404 means push is off', async () => {
    const key = 'B'.repeat(87);
    const ok = vi.fn<typeof fetch>(async () => Response.json({ publicKey: key }));
    expect(await pushKey('http://s', ok)).toBe(key);
    expect(ok.mock.calls[0]?.[0]).toBe('http://s/api/push/key');
    expect(
      await pushKey(
        'http://s',
        vi.fn<typeof fetch>(async () => new Response(null, { status: 404 })),
      ),
    ).toBeNull();
    expect(
      await pushKey(
        'http://s',
        vi.fn<typeof fetch>(async () => Response.json({ publicKey: '<x>' })),
      ),
    ).toBeNull();
  });

  it('sends only the subscription fields, the switch, and «Вимкнути все» as all', async () => {
    const f = vi.fn<typeof fetch>(async (_u, init) =>
      init?.method === 'GET' || init?.method === 'PUT'
        ? Response.json(PREFS)
        : new Response(null, { status: 204 }),
    );
    const api = new PushApi('http://s', 'tok', f);
    expect(await api.prefs()).toEqual({ ...PREFS, minor: false });
    expect(await api.setPref('weekly', false)).toEqual({ ...PREFS, minor: false });
    expect(JSON.parse(String(f.mock.calls[1]?.[1]?.body))).toEqual({ weekly: false });
    const sub = { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'p', auth: 'a' } };
    expect(await api.subscribe({ ...sub, expirationTime: null } as typeof sub)).toBe(true);
    expect(JSON.parse(String(f.mock.calls[2]?.[1]?.body))).toEqual(sub);
    expect(await api.unsubscribe(null)).toBe(true);
    expect(JSON.parse(String(f.mock.calls[3]?.[1]?.body))).toEqual({ all: true });
    expect(f.mock.calls[3]?.[1]?.headers).toMatchObject({ Authorization: 'Bearer tok' });
    expect(parsePushPrefs({ ...PREFS, weekly: 'no' })).toBeNull();
    expect(parsePushPrefs({ ...PREFS, minor: true })?.minor).toBe(true);
  });
});

describe('Settings → «Сповіщення»', () => {
  let host: HTMLDivElement;
  let root: Root;
  const KEY = 'B'.repeat(87);
  let prefs = { friends: true, weekly: true, yourTurn: true, subscribed: false };
  let sub: { unsubscribe: () => Promise<boolean>; toJSON: () => unknown } | null = null;
  let permission: NotificationPermission = 'default';

  const flush = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) await act(() => new Promise<void>((r) => setTimeout(r, 0)));
  };

  beforeEach(() => {
    localStorage.setItem('rollisle.session', 'tok');
    prefs = { friends: true, weekly: true, yourTurn: true, subscribed: false };
    sub = null;
    permission = 'default';
    const reg = {
      pushManager: {
        getSubscription: async () => sub,
        subscribe: async () => {
          sub = {
            unsubscribe: async () => {
              sub = null;
              return true;
            },
            toJSON: () => ({
              endpoint: 'https://fcm.googleapis.com/x',
              keys: { p256dh: 'p', auth: 'a' },
            }),
          };
          return sub;
        },
      },
    };
    vi.stubGlobal('PushManager', function PushManager() {});
    const notification = function Notification() {};
    Object.defineProperty(notification, 'permission', { get: () => permission });
    Object.defineProperty(notification, 'requestPermission', {
      value: async () => {
        permission = 'granted';
        return permission;
      },
    });
    vi.stubGlobal('Notification', notification);
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: async () => reg,
        ready: Promise.resolve(reg),
        getRegistration: async () => reg,
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (url, init) => {
        const u = String(url);
        if (u.endsWith('/api/push/key')) return Response.json({ publicKey: KEY });
        if (u.endsWith('/api/push/subscriptions')) {
          prefs = { ...prefs, subscribed: init?.method === 'POST' };
          return new Response(null, { status: 204 });
        }
        if (init?.method === 'PUT') prefs = { ...prefs, ...JSON.parse(String(init.body)) };
        return Response.json(prefs);
      }),
    );
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'serviceWorker');
    localStorage.clear();
  });

  const render = async (): Promise<void> => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <NotificationsSetting />
        </I18nProvider>,
      ),
    );
    await flush();
  };
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  it('turns push on after the system prompt, then shows the three switches and «Вимкнути все»', async () => {
    await render();
    expect(q('push-settings')?.textContent).toContain('Сповіщення');
    act(() => q('push-enable')?.click());
    await flush();
    expect(sub).not.toBeNull();
    expect((q('push-yourTurn') as HTMLInputElement).checked).toBe(true);
    act(() => q('push-weekly')?.click());
    await flush();
    expect(prefs.weekly).toBe(false);
    expect((q('push-weekly') as HTMLInputElement).checked).toBe(false);
    const off = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Вимкнути все');
    act(() => off?.click());
    await flush();
    expect(sub).toBeNull();
    expect(q('push-enable')).not.toBeNull();
  });

  it('results card: «Так» turns push on after a match with a friend, once per device', async () => {
    localStorage.setItem(AGE_KEY, 'adult');
    const show = async (withFriend: boolean): Promise<void> => {
      act(() =>
        root.render(
          <I18nProvider locale="uk">
            <PushAsk withFriend={withFriend} />
          </I18nProvider>,
        ),
      );
      await flush();
    };
    await show(false);
    expect(q('push-ask')).toBeNull();
    await show(true);
    expect(q('push-ask')?.textContent).toContain('Сказати, коли друг кличе грати?');
    expect(localStorage.getItem(ASKED_KEY)).toBe('1');
    act(() => q('push-ask-yes')?.click());
    await flush();
    expect(sub).not.toBeNull();
    expect(q('push-ask-line')?.textContent).toBe(
      'Сповіщення увімкнено. Змінити можна в Налаштуваннях',
    );
    act(() => root.unmount());
    root = createRoot(host);
    permission = 'default';
    await show(true);
    expect(q('push-ask')).toBeNull();
  });

  it('says the browser blocked it, and hides when the server has push off', async () => {
    permission = 'denied';
    await render();
    expect(q('push-blocked')).not.toBeNull();
    act(() => root.unmount());
    root = createRoot(host);
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => new Response(null, { status: 404 })),
    );
    await render();
    expect(q('push-settings')).toBeNull();
  });
});
