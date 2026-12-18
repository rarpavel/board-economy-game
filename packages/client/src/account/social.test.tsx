// @vitest-environment jsdom
/**
 * Issue 109 decision 7: Google, Apple and Discord on the «Прив'язка входу» steps (purchase card, profile, onboarding
 * sign-in use the same steps) and «Способи входу» of an account. The provider flow itself is injected (net/social.ts).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { AccountApi, type SocialResult } from '../net/account.ts';
import type { TokenStore } from '../net/token-store.ts';
import { AccountSection } from './AccountSection.tsx';
import { LinkEmail } from './LinkEmail.tsx';
import type { RunSocial } from './SocialButtons.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function memoryTokens(): TokenStore {
  let value: string | null = 'tok';
  return {
    get: async () => value,
    set: async (t: string) => {
      value = t;
    },
    clear: async () => {
      value = null;
    },
  };
}

const answer = (status: number, json?: unknown): Response =>
  json === undefined ? new Response(null, { status }) : Response.json(json, { status });

function server(routes: Record<string, Response[]>) {
  return vi.fn<typeof fetch>(async (url) => {
    const path = new URL(String(url)).pathname;
    const next = routes[path]?.shift();
    if (next === undefined) throw new Error(`unexpected ${path}`);
    return next;
  });
}

/** Answers each provider flow with the next result, recording what was started. */
function flows(...results: SocialResult[]) {
  return vi.fn<RunSocial>(async () => results.shift() ?? 'failed');
}

let host: HTMLDivElement;
let root: Root;
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const settle = async () => {
  for (let i = 0; i < 5; i++) await act(() => new Promise<void>((r) => setTimeout(r, 0)));
};

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("«Прив'язка входу» with providers", () => {
  const render = (run: RunSocial, mode: 'link' | 'signIn' = 'link') => {
    const onLinked = vi.fn();
    const onCancel = vi.fn();
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <LinkEmail
            api={new AccountApi('http://s', memoryTokens(), server({}))}
            onLinked={onLinked}
            onCancel={onCancel}
            mode={mode}
            providers={['google', 'apple', 'discord']}
            runSocial={run}
          />
        </I18nProvider>,
      ),
    );
    return { onLinked, onCancel };
  };

  it('one button per provider above the email; linked → done', async () => {
    const run = flows('linked');
    const { onLinked } = render(run);
    expect(q('social-google')?.textContent).toBe('Увійти через Google');
    expect(q('social-apple')?.textContent).toBe('Увійти через Apple');
    expect(q('social-discord')?.textContent).toBe('Увійти через Discord');
    expect(host.textContent).toContain('Або поштою');
    act(() => q('social-google')?.click());
    await settle();
    expect(run).toHaveBeenCalledWith(expect.any(AccountApi), expect.any(String), 'google', 'link');
    expect(onLinked).toHaveBeenCalled();
  });

  it('the login has an account: the merge dialog, «Продовжити» signs in with the same provider', async () => {
    const run = flows('exists', 'signedIn');
    const { onLinked } = render(run);
    act(() => q('social-apple')?.click());
    await settle();
    expect(q('link-exists')).not.toBeNull();
    expect(onLinked).not.toHaveBeenCalled();
    act(() => q('link-continue')?.click());
    await settle();
    expect(run).toHaveBeenLastCalledWith(
      expect.any(AccountApi),
      expect.any(String),
      'apple',
      'signIn',
    );
    expect(onLinked).toHaveBeenCalled();
  });

  it('a fresh device signs in; no account, a seated guest, a failure each leave their line; cancel says nothing', async () => {
    const run = flows('noAccount', 'inMatch', 'failed', 'cancelled');
    const { onLinked } = render(run, 'signIn');
    act(() => q('social-discord')?.click());
    await settle();
    expect(run).toHaveBeenLastCalledWith(
      expect.any(AccountApi),
      expect.any(String),
      'discord',
      'signIn',
    );
    expect(q('link-line')?.textContent).toBe(
      "З цим входом ще немає акаунта. Прив'яжи його до гостя в профілі",
    );
    act(() => q('social-discord')?.click());
    await settle();
    expect(q('link-line')?.textContent).toBe('Спершу заверши партію, потім входь');
    act(() => q('social-discord')?.click());
    await settle();
    expect(q('link-line')?.textContent).toBe('Не вдалося увійти. Спробуй ще раз');
    act(() => q('social-discord')?.click());
    await settle();
    expect(q('link-line')?.textContent).toBe('');
    expect(onLinked).not.toHaveBeenCalled();
  });

  it('no providers on this server: only the email steps', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <LinkEmail
            api={new AccountApi('http://s', memoryTokens(), server({}))}
            onLinked={vi.fn()}
            onCancel={vi.fn()}
            providers={[]}
          />
        </I18nProvider>,
      ),
    );
    expect(q('social-logins')).toBeNull();
    expect(host.textContent).not.toContain('Або поштою');
    expect(q('link-email')).not.toBeNull();
  });
});

describe('«Способи входу» of an account', () => {
  it("linked providers say «Прив'язано», the rest can be linked; another account's login is refused", async () => {
    const f = server({
      '/api/auth/get-session': [answer(200, { user: { isAnonymous: false } })],
      '/api/auth/list-accounts': [
        answer(200, [{ providerId: 'google' }]),
        answer(200, [{ providerId: 'google' }, { providerId: 'discord' }]),
      ],
    });
    const run = flows('otherAccount', 'linked');
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <AccountSection
            api={new AccountApi('http://s', memoryTokens(), f)}
            providers={['google', 'discord']}
            runSocial={run}
          />
        </I18nProvider>,
      ),
    );
    await settle();
    expect(q('method-google')?.textContent).toBe("Google · Прив'язано");
    expect(q('social-google')).toBeNull();
    act(() => q('social-discord')?.click());
    await settle();
    expect(q('methods-line')?.textContent).toBe('Цей вхід уже належить іншому акаунту');
    act(() => q('social-discord')?.click());
    await settle();
    expect(q('method-discord')).not.toBeNull();
    expect(q('social-discord')).toBeNull();
  });
});
