// @vitest-environment jsdom
/** Spec §25 З561, З562: leaving a player drops the subscription, an old key is replaced, Settings says what to do. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startOver } from '../app/sessionCheck.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { PushApi } from '../net/push.ts';
import { NotificationsSetting } from '../settings/NotificationsSetting.tsx';
import { enablePush, forgetPush, keyBytes } from './worker.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const KEY = 'B'.repeat(87);
const OLD = `C${'B'.repeat(86)}`;
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

interface FakeSub {
  readonly options: { readonly applicationServerKey: ArrayBuffer };
  unsubscribe(): Promise<boolean>;
  toJSON(): unknown;
}
let sub: FakeSub | null = null;
let hang = false;
const made: string[] = [];

function subscription(key: string): FakeSub {
  return {
    options: { applicationServerKey: keyBytes(key).buffer },
    unsubscribe: () => {
      if (hang) return new Promise(() => undefined);
      sub = null;
      return Promise.resolve(true);
    },
    toJSON: () => ({
      endpoint: 'https://fcm.googleapis.com/x',
      keys: { p256dh: 'p', auth: 'a' },
    }),
  };
}

function withPush(): void {
  const reg = {
    pushManager: {
      getSubscription: async () => sub,
      subscribe: async () => {
        // The browser's rule: one key per registration at a time.
        if (sub !== null) throw new DOMException('other key', 'InvalidStateError');
        made.push(KEY);
        sub = subscription(KEY);
        return sub;
      },
    },
  };
  vi.stubGlobal('PushManager', function PushManager() {});
  vi.stubGlobal(
    'Notification',
    Object.assign(function Notification() {}, {
      permission: 'granted',
      requestPermission: async () => 'granted',
    }),
  );
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      register: async () => reg,
      ready: Promise.resolve(reg),
      getRegistration: async () => reg,
    },
  });
}

beforeEach(() => {
  sub = null;
  hang = false;
  made.length = 0;
  localStorage.setItem('rollisle.session', 'tok');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'serviceWorker');
  localStorage.clear();
});

describe('leaving the player on this device (З561)', () => {
  it('starting over drops the browser subscription before the reload', async () => {
    withPush();
    sub = subscription(KEY);
    const reload = vi.fn(() => expect(sub).toBeNull());
    await startOver(null, reload);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('the token stays while the push service is asked, so a tap meanwhile makes no new guest', async () => {
    vi.useFakeTimers();
    withPush();
    sub = subscription(KEY);
    hang = true;
    const reload = vi.fn();
    void startOver(null, reload);
    await vi.advanceTimersByTimeAsync(1_900);
    expect(localStorage.getItem('rollisle.session')).toBe('tok');
    await vi.advanceTimersByTimeAsync(200);
    expect(localStorage.getItem('rollisle.session')).toBeNull();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('a push service that does not answer holds it for 2 s at most', async () => {
    vi.useFakeTimers();
    withPush();
    sub = subscription(KEY);
    hang = true;
    const done = vi.fn();
    void forgetPush().then(done);
    await vi.advanceTimersByTimeAsync(1_900);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toHaveBeenCalledOnce();
  });
});

it('a subscription made with an older server key is replaced, a current one is kept', async () => {
  withPush();
  const api = new PushApi(
    'http://s',
    'tok',
    vi.fn<typeof fetch>(async () => new Response(null, { status: 204 })),
  );
  sub = subscription(OLD);
  expect(await enablePush(api, KEY)).toBe('granted');
  expect(made).toEqual([KEY]);
  expect(await enablePush(api, KEY)).toBe('granted');
  expect(made).toEqual([KEY]);
});

describe('Settings where push cannot come (З562)', () => {
  let host: HTMLDivElement;
  let root: Root;
  const render = async (userAgent: string): Promise<void> => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (url) =>
        String(url).endsWith('/api/push/key')
          ? Response.json({ publicKey: KEY })
          : new Response(null, { status: 404 }),
      ),
    );
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <NotificationsSetting />
        </I18nProvider>,
      ),
    );
    for (let i = 0; i < 6; i++) await act(() => new Promise<void>((r) => setTimeout(r, 0)));
  };
  const q = (id: string) => host.querySelector(`[data-testid="${id}"]`);

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('iPhone Safari gets the 2 install steps; a messenger there gets nothing', async () => {
    await render(IPHONE);
    expect(q('push-install')?.querySelectorAll('li')).toHaveLength(2);
    act(() => root.unmount());
    root = createRoot(host);
    await render(`${IPHONE} Instagram 300.0`);
    expect(q('push-settings')).toBeNull();
  });

  it('an app shell points to the browser, even where the push API is present', async () => {
    withPush();
    await render('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/140 RollisleApp/1.1');
    expect(q('push-app')?.textContent).toContain('play.rollisle.com');
    expect(q('push-enable')).toBeNull();
  });
});
