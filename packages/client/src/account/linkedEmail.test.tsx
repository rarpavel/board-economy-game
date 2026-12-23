// @vitest-environment jsdom
/**
 * Scenario audit r2 group 6 L1, L2, L4: «Акаунт» names the linked email; the email form says why and that a 6-digit
 * code comes (only when linking, not when signing in); the nick field in «Профіль» is «Новий нік», not «Або впиши свій».
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { AccountApi } from '../net/account.ts';
import type { TokenStore } from '../net/token-store.ts';
import { AccountSection } from './AccountSection.tsx';
import { LinkEmail } from './LinkEmail.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tokens = (): TokenStore => ({
  get: async () => 'tok',
  set: async () => undefined,
  clear: async () => undefined,
});
const answer = (status: number, json?: unknown): Response =>
  json === undefined ? new Response(null, { status }) : Response.json(json, { status });
function server(routes: Record<string, Response[]>) {
  return vi.fn<typeof fetch>(async (url) => {
    const path = new URL(String(url)).pathname;
    return routes[path]?.shift() ?? answer(404);
  });
}

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const flush = async () => {
  for (let i = 0; i < 6; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
};

describe('which email the login is linked to', () => {
  it('an account sees its email; a guest does not', async () => {
    const f = server({
      '/api/auth/get-session': [
        answer(200, { user: { isAnonymous: false, email: 'olia@mail.co' } }),
        answer(200, { user: { isAnonymous: true, email: 'temp@anon.invalid' } }),
        answer(200, { user: { isAnonymous: false, email: 'x1@anonymous.placeholder.invalid' } }),
      ],
    });
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <AccountSection key="a" api={new AccountApi('http://s', tokens(), f)} />
        </I18nProvider>,
      ),
    );
    await flush();
    expect(q('account-email')?.textContent).toBe('Пошта: olia@mail.co');
    act(() =>
      root.render(
        <I18nProvider locale="en">
          <AccountSection key="b" api={new AccountApi('http://s', tokens(), f)} />
        </I18nProvider>,
      ),
    );
    await flush();
    expect(q('account')).not.toBeNull();
    expect(q('account-email')).toBeNull();
    // An ex-guest who linked only Google keeps the placeholder address: not shown.
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <AccountSection key="c" api={new AccountApi('http://s', tokens(), f)} />
        </I18nProvider>,
      ),
    );
    await flush();
    expect(q('account-linked')).not.toBeNull();
    expect(q('account-email')).toBeNull();
  });
});

describe('the email form says why', () => {
  const render = (mode: 'link' | 'signIn', locale: 'uk' | 'en' = 'uk') =>
    act(() =>
      root.render(
        <I18nProvider locale={locale}>
          <LinkEmail
            key={mode + locale}
            api={new AccountApi('http://s', tokens(), server({}))}
            mode={mode}
            providers={[]}
            onLinked={() => undefined}
            onCancel={() => undefined}
          />
        </I18nProvider>,
      ),
    );

  it('linking: a 6-digit code and what it is for', () => {
    render('link');
    expect(q('link-email-why')?.textContent).toBe(
      'Надішлемо на пошту код із 6 цифр. З цією поштою увійдеш на іншому пристрої з тим самим прогресом',
    );
    render('link', 'en');
    expect(q('link-email-why')?.textContent).toContain('6-digit code');
  });

  it('signing in: no such line', () => {
    render('signIn');
    expect(q('link-email-why')).toBeNull();
  });
});
