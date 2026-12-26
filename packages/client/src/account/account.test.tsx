// @vitest-environment jsdom
/** #109 decision 2: the link-email API client, the «Прив'язка входу» steps and the purchase card that waits on them. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { AccountApi, plausibleEmail } from '../net/account.ts';
import { ShopApi } from '../net/shop.ts';
import type { TokenStore } from '../net/token-store.ts';
import { BuyCard } from '../shop/BuyCard.tsx';
import { AccountSection } from './AccountSection.tsx';
import {
  GUEST_BANNER_EVERY_MS,
  GUEST_BANNER_KEY,
  GuestBanner,
  guestBannerDue,
} from './GuestBanner.tsx';
import { LinkEmail } from './LinkEmail.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function memoryTokens(initial: string | null = 'guest-tok'): TokenStore & { value: string | null } {
  const store = {
    value: initial,
    get: async () => store.value,
    set: async (t: string) => {
      store.value = t;
    },
    clear: async () => {
      store.value = null;
    },
  };
  return store;
}

const answer = (status: number, json?: unknown): Response =>
  json === undefined ? new Response(null, { status }) : Response.json(json, { status });

/** Routes by path: each entry answers its path, in order of calls. */
function server(routes: Record<string, Response[]>) {
  return vi.fn<typeof fetch>(async (url) => {
    const path = new URL(String(url)).pathname;
    const next = routes[path]?.shift();
    if (next === undefined) throw new Error(`unexpected ${path}`);
    return next;
  });
}

describe('AccountApi', () => {
  it('sends the guest token and maps every answer of the two link steps', async () => {
    const tokens = memoryTokens();
    const f = server({
      '/api/account/link-email': [
        answer(200, { sent: true }),
        answer(404),
        answer(409, { error: 'notGuest' }),
        answer(429),
        answer(500),
      ],
      '/api/account/link-email/verify': [
        answer(200, { result: 'linked' }),
        answer(200, { result: 'accountExists' }),
        answer(400, { error: 'invalidOtp' }),
        answer(409, { error: 'taken' }),
        answer(429),
      ],
    });
    const api = new AccountApi('http://s', tokens, f);
    expect(await api.linkEmail('a@b.co')).toBe('sent');
    expect(f.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      headers: { Authorization: 'Bearer guest-tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.co' }),
    });
    expect(await api.linkEmail('a@b.co')).toBe('unavailable');
    expect(await api.linkEmail('a@b.co')).toBe('notGuest');
    expect(await api.linkEmail('a@b.co')).toBe('rateLimited');
    expect(await api.linkEmail('a@b.co')).toBe('failed');
    expect(await api.verify('a@b.co', '123456')).toBe('linked');
    expect(await api.verify('a@b.co', '123456')).toBe('accountExists');
    expect(await api.verify('a@b.co', '000000')).toBe('invalidOtp');
    expect(await api.verify('a@b.co', '123456')).toBe('taken');
    expect(await api.verify('a@b.co', '123456')).toBe('rateLimited');
  });

  it('the merge sign-in keeps the account token; a refusal keeps the guest', async () => {
    const tokens = memoryTokens();
    const f = server({
      '/api/auth/sign-in/email-otp': [
        answer(409, { message: 'inMatch' }),
        answer(401),
        answer(200, { token: 'acct-tok', user: { id: 'u1' } }),
      ],
    });
    const api = new AccountApi('http://s', tokens, f);
    expect(await api.mergeInto('a@b.co', '123456')).toBe('inMatch');
    expect(await api.mergeInto('a@b.co', '123456')).toBe('invalidOtp');
    expect(tokens.value).toBe('guest-tok');
    expect(await api.mergeInto('a@b.co', '123456')).toBe('merged');
    expect(tokens.value).toBe('acct-tok');
  });

  it('guest or account from the session; unknown without a token or a connection', async () => {
    const f = server({
      '/api/auth/get-session': [
        answer(200, { user: { isAnonymous: true } }),
        answer(200, { user: { isAnonymous: false } }),
        answer(503),
      ],
    });
    const api = new AccountApi('http://s', memoryTokens(), f);
    expect(await api.isGuest()).toBe(true);
    expect(await api.isGuest()).toBe(false);
    expect(await api.isGuest()).toBeNull();
    expect(await new AccountApi('http://s', memoryTokens(null), f).isGuest()).toBeNull();
    expect(plausibleEmail('a@b.co')).toBe(true);
    expect(plausibleEmail('a@b')).toBe(false);
    expect(plausibleEmail('a b@c.d')).toBe(false);
  });
});

describe("«Прив'язка входу» by email", () => {
  let host: HTMLDivElement;
  let root: Root;
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) await act(() => new Promise<void>((r) => setTimeout(r, 0)));
  };
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const type = (id: string, value: string): void => {
    const input = q(id) as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      set?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    localStorage.clear();
  });

  const render = (api: AccountApi, onLinked = vi.fn(), onCancel = vi.fn()) => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <LinkEmail api={api} onLinked={onLinked} onCancel={onCancel} />
        </I18nProvider>,
      ),
    );
    return { onLinked, onCancel };
  };

  it('address → code → linked; a wrong code says so and keeps the step', async () => {
    const f = server({
      '/api/account/link-email': [answer(200, { sent: true })],
      '/api/account/link-email/verify': [
        answer(400, { error: 'invalidOtp' }),
        answer(200, { result: 'linked' }),
      ],
    });
    const { onLinked } = render(new AccountApi('http://s', memoryTokens(), f));
    expect((q('link-send') as HTMLButtonElement).disabled).toBe(true);
    type('link-email', ' Me@Mail.CO ');
    act(() => q('link-send')?.click());
    await flush();
    expect(JSON.parse(String(f.mock.calls[0]?.[1]?.body))).toEqual({ email: 'me@mail.co' });
    expect(q('link-code-step')?.textContent).toContain('Код надіслано на me@mail.co');
    type('link-code', '12a34-56');
    expect((q('link-code') as HTMLInputElement).value).toBe('123456');
    act(() => q('link-confirm')?.click());
    await flush();
    expect(q('link-line')?.textContent).toBe('Код не підходить. Перевір лист і спробуй ще');
    act(() => q('link-confirm')?.click());
    await flush();
    expect(onLinked).toHaveBeenCalledOnce();
  });

  it('an address with an account: «Продовжити» merges, «Скасувати» leaves the guest as is', async () => {
    const tokens = memoryTokens();
    const f = server({
      '/api/account/link-email': [answer(200, { sent: true })],
      '/api/account/link-email/verify': [answer(200, { result: 'accountExists' })],
      '/api/auth/sign-in/email-otp': [
        answer(409, { message: 'inMatch' }),
        answer(200, { token: 'acct-tok' }),
      ],
    });
    const { onLinked, onCancel } = render(new AccountApi('http://s', tokens, f));
    type('link-email', 'me@mail.co');
    act(() => q('link-send')?.click());
    await flush();
    type('link-code', '123456');
    act(() => q('link-confirm')?.click());
    await flush();
    expect(q('link-exists')?.textContent).toContain(
      'Цей вхід уже має акаунт. Твій прогрес гостя додамо в нього',
    );
    act(() => q('link-continue')?.click());
    await flush();
    expect(q('link-line')?.textContent).toBe('Спершу заверши партію, потім входь');
    expect(tokens.value).toBe('guest-tok');
    act(() => q('link-continue')?.click());
    await flush();
    expect(tokens.value).toBe('acct-tok');
    expect(onLinked).toHaveBeenCalledOnce();
    act(() => q('link-cancel')?.click());
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('a server without email codes says so; too many codes says so', async () => {
    const f = server({ '/api/account/link-email': [answer(404), answer(429)] });
    render(new AccountApi('http://s', memoryTokens(), f));
    type('link-email', 'me@mail.co');
    act(() => q('link-send')?.click());
    await flush();
    expect(q('link-line')?.textContent).toBe('Вхід поштою поки недоступний');
    act(() => q('link-send')?.click());
    await flush();
    expect(q('link-line')?.textContent).toBe('Забагато спроб. Спробуй за годину');
  });

  it('the purchase card: a guest links here and comes back to the same card', async () => {
    const shop = vi.fn<typeof fetch>(async () =>
      Response.json({ error: 'needs_account' }, { status: 403 }),
    );
    const f = server({
      '/api/account/link-email': [answer(200, { sent: true })],
      '/api/account/link-email/verify': [answer(200, { result: 'linked' })],
    });
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <BuyCard
            api={new ShopApi('http://s', 'tok', shop)}
            account={new AccountApi('http://s', memoryTokens(), f)}
            itemId="skin.test"
            name="Тест"
            price="99,00 ₴"
            country="PL"
            onClose={() => undefined}
            onOwned={() => undefined}
            onNotAllowed={() => undefined}
            go={() => undefined}
          />
        </I18nProvider>,
      ),
    );
    act(() => q('buy-waiver')?.click());
    act(() => q('buy-pay')?.click());
    await flush();
    expect(q('buy-needs-account')).not.toBeNull();
    expect(q('buy-pay')).toBeNull();
    type('link-email', 'me@mail.co');
    act(() => q('link-send')?.click());
    await flush();
    type('link-code', '123456');
    act(() => q('link-confirm')?.click());
    await flush();
    expect(q('buy-linked')?.textContent).toBe("Вхід прив'язано");
    expect(q('buy-pay')).not.toBeNull();
    expect((q('buy-waiver') as HTMLInputElement).checked).toBe(true);
  });

  it('«Акаунт» in the profile: a guest links here, an account says it is linked, unknown shows nothing', async () => {
    const f = server({
      '/api/auth/get-session': [
        answer(200, { user: { isAnonymous: true } }),
        answer(200, { user: { isAnonymous: false } }),
      ],
      '/api/account/link-email': [answer(200, { sent: true })],
      '/api/account/link-email/verify': [answer(200, { result: 'linked' })],
    });
    const show = async (api: AccountApi): Promise<void> => {
      act(() =>
        root.render(
          <I18nProvider locale="uk">
            <AccountSection key={String(f.mock.calls.length)} api={api} />
          </I18nProvider>,
        ),
      );
      await flush();
    };
    await show(new AccountApi('http://s', memoryTokens(), f));
    expect(q('account')?.textContent).toContain(
      "Ти граєш як гість. Прив'яжи вхід, щоб не втратити прогрес",
    );
    act(() => q('account-link')?.click());
    type('link-email', 'me@mail.co');
    act(() => q('link-send')?.click());
    await flush();
    type('link-code', '123456');
    act(() => q('link-confirm')?.click());
    await flush();
    expect(q('account-linked')?.textContent).toBe("Вхід прив'язано");
    expect(q('account-link')).toBeNull();

    await show(new AccountApi('http://s', memoryTokens(), f));
    expect(q('account-linked')).not.toBeNull();
    expect(q('account-link')).toBeNull();

    await show(new AccountApi('http://s', memoryTokens(null), f));
    expect(q('account')).toBeNull();
  });

  it('the hub banner: a guest only, then not again for 3 days', async () => {
    let t = 1_000_000;
    const now = (): number => t;
    const f = server({
      '/api/auth/get-session': [
        answer(200, { user: { isAnonymous: true } }),
        answer(200, { user: { isAnonymous: true } }),
      ],
    });
    const api = new AccountApi('http://s', memoryTokens(), f);
    const open = vi.fn();
    const show = async (key: string): Promise<void> => {
      act(() =>
        root.render(
          <I18nProvider locale="uk">
            <GuestBanner key={key} api={api} now={now} onOpen={open} />
          </I18nProvider>,
        ),
      );
      await flush();
    };
    await show('a');
    expect(q('guest-banner')?.textContent).toBe('Ти гість · Зберегти прогрес');
    act(() => q('guest-banner')?.click());
    expect(open).toHaveBeenCalledOnce();
    expect(localStorage.getItem(GUEST_BANNER_KEY)).toBe(String(t));
    t += GUEST_BANNER_EVERY_MS - 1;
    await show('b');
    expect(q('guest-banner')).toBeNull();
    expect(f).toHaveBeenCalledOnce();
    t += 1;
    await show('c');
    expect(q('guest-banner')).not.toBeNull();
    expect(guestBannerDue({ getItem: () => 'x', setItem: () => undefined }, 5)).toBe(true);
  });

  it('the purchase card after a merge pays with the account token, not the merged guest', async () => {
    const tokens = memoryTokens();
    const auth: string[] = [];
    const answers = [
      Response.json({ error: 'needs_account' }, { status: 403 }),
      Response.json({ checkoutId: '0f8fad5b-d9cb-469f-a165-70867728950e', redirectUrl: '/x' }),
    ];
    const shop = vi.fn<typeof fetch>(async (_url, init) => {
      auth.push(String((init?.headers as Record<string, string>)['Authorization']));
      return answers.shift() ?? Response.error();
    });
    const f = server({
      '/api/account/link-email': [answer(200, { sent: true })],
      '/api/account/link-email/verify': [answer(200, { result: 'accountExists' })],
      '/api/auth/sign-in/email-otp': [answer(200, { token: 'acct-tok' })],
    });
    const go = vi.fn<(url: string) => void>();
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <BuyCard
            api={new ShopApi('http://s', tokens, shop)}
            account={new AccountApi('http://s', tokens, f)}
            itemId="skin.test"
            name="Тест"
            price="99,00 ₴"
            country="PL"
            onClose={() => undefined}
            onOwned={() => undefined}
            onNotAllowed={() => undefined}
            go={go}
          />
        </I18nProvider>,
      ),
    );
    act(() => q('buy-waiver')?.click());
    act(() => q('buy-pay')?.click());
    await flush();
    type('link-email', 'me@mail.co');
    act(() => q('link-send')?.click());
    await flush();
    type('link-code', '123456');
    act(() => q('link-confirm')?.click());
    await flush();
    act(() => q('link-continue')?.click());
    await flush();
    act(() => q('buy-pay')?.click());
    await flush();
    expect(auth).toEqual(['Bearer guest-tok', 'Bearer acct-tok']);
    expect(go).toHaveBeenCalledOnce();
  });

  it('a fresh device signs in: a sign-in code, then the sign-in that takes in the new guest', async () => {
    const tokens = memoryTokens();
    const f = server({
      '/api/auth/email-otp/send-verification-otp': [answer(200, { success: true })],
      '/api/auth/sign-in/email-otp': [answer(401), answer(200, { token: 'acct-tok' })],
    });
    const onLinked = vi.fn();
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <LinkEmail
            api={new AccountApi('http://s', tokens, f)}
            mode="signIn"
            onLinked={onLinked}
            onCancel={() => undefined}
          />
        </I18nProvider>,
      ),
    );
    type('link-email', 'me@mail.co');
    act(() => q('link-send')?.click());
    await flush();
    expect(JSON.parse(String(f.mock.calls[0]?.[1]?.body))).toEqual({
      email: 'me@mail.co',
      type: 'sign-in',
    });
    type('link-code', '123456');
    act(() => q('link-confirm')?.click());
    await flush();
    expect(q('link-line')?.textContent).toBe('Код не підходить. Перевір лист і спробуй ще');
    act(() => q('link-confirm')?.click());
    await flush();
    expect(tokens.value).toBe('acct-tok');
    expect(onLinked).toHaveBeenCalledOnce();
  });
});
