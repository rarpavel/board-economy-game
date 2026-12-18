// @vitest-environment jsdom
/** Issue 109 decision 5, UX v2 §4.3: «Вийти» for an account, «Видалити акаунт» for both, re-auth by code. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { AccountApi } from '../net/account.ts';
import type { TokenStore } from '../net/token-store.ts';
import { ONBOARDED_KEY } from '../onboarding/state.ts';
import { AccountSection } from './AccountSection.tsx';
import { DeletionBanner } from './DeletionBanner.tsx';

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
    const next = routes[path]?.shift();
    if (next === undefined) throw new Error(`unexpected ${path}`);
    return next;
  });
}

describe('«Акаунт»: sign out and delete', () => {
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
  const render = async (f: typeof fetch, done: () => void): Promise<void> => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <AccountSection api={new AccountApi('http://s', tokens(), f)} done={done} />
        </I18nProvider>,
      ),
    );
    await flush();
  };

  beforeEach(() => {
    localStorage.setItem('rollisle.session', 'tok');
    localStorage.setItem(ONBOARDED_KEY, '1');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    localStorage.clear();
  });

  it('a guest has no «Вийти»; deleting needs the checkbox and starts the device over', async () => {
    const f = server({
      '/api/auth/get-session': [answer(200, { user: { isAnonymous: true } })],
      '/api/account/delete': [answer(409, { error: 'inMatch' }), answer(200, { deleted: 'now' })],
    });
    const done = vi.fn();
    await render(f, done);
    expect(q('account-sign-out')).toBeNull();
    act(() => q('account-delete')?.click());
    expect(q('delete-account')?.textContent).toContain('Я розумію, що це не скасувати');
    expect((q('delete-forever') as HTMLButtonElement).disabled).toBe(true);
    act(() => q('delete-agree')?.click());
    act(() => q('delete-forever')?.click());
    await flush();
    expect(q('delete-line')?.textContent).toBe('Спершу вийди з кімнати чи партії');
    act(() => q('delete-forever')?.click());
    await flush();
    expect(done).toHaveBeenCalledOnce();
    expect(localStorage.getItem('rollisle.session')).toBeNull();
    expect(localStorage.getItem(ONBOARDED_KEY)).toBeNull();
  });

  it('an account: an old session confirms by code, then «Акаунт буде видалено …»', async () => {
    const f = server({
      '/api/auth/get-session': [answer(200, { user: { isAnonymous: false } })],
      '/api/account/delete': [
        answer(403, { error: 'reauth' }),
        answer(200, { deleted: 'scheduled', deletionAt: '2026-12-25T10:00:00.000Z' }),
      ],
      '/api/auth/email-otp/send-verification-otp': [answer(200, { success: true })],
      '/api/auth/sign-in/email-otp': [answer(200, { token: 'fresh' })],
    });
    const done = vi.fn();
    await render(f, done);
    act(() => q('account-delete')?.click());
    expect(q('delete-account')?.textContent).toContain(
      'Я розумію, що через 7 днів це не скасувати',
    );
    act(() => q('delete-agree')?.click());
    act(() => q('delete-forever')?.click());
    await flush();
    expect(q('delete-reauth')).not.toBeNull();
    type('link-email', 'me@mail.co');
    act(() => q('link-send')?.click());
    await flush();
    type('link-code', '123456');
    act(() => q('link-confirm')?.click());
    await flush();
    expect(q('delete-scheduled')?.textContent).toContain('Акаунт буде видалено 25 грудня 2026');
    expect(done).not.toHaveBeenCalled();
    act(() => q('delete-ok')?.click());
    await flush();
    expect(done).toHaveBeenCalledOnce();
  });

  it('«Вийти» drops the session even when the server does not answer', async () => {
    const f = server({
      '/api/auth/get-session': [answer(200, { user: { isAnonymous: false } })],
      '/api/auth/sign-out': [answer(503)],
    });
    const done = vi.fn();
    await render(f, done);
    act(() => q('account-sign-out')?.click());
    await flush();
    expect(f.mock.calls.at(-1)?.[1]).toMatchObject({ method: 'POST' });
    expect(done).toHaveBeenCalledOnce();
    expect(localStorage.getItem(ONBOARDED_KEY)).toBeNull();
  });

  it('the hub during the 7 days: the date, «Скасувати видалення» clears it; nothing for a guest', async () => {
    const f = server({
      '/api/auth/get-session': [
        answer(200, { user: { isAnonymous: false, deletionAt: '2026-12-25T10:00:00.000Z' } }),
        answer(200, { user: { isAnonymous: true, deletionAt: null } }),
      ],
      '/api/account/delete/cancel': [answer(500), answer(200, { deleted: null })],
    });
    const show = async (key: string): Promise<void> => {
      act(() =>
        root.render(
          <I18nProvider locale="uk">
            <DeletionBanner
              key={key}
              api={new AccountApi('http://s', tokens(), f)}
              done={vi.fn()}
            />
          </I18nProvider>,
        ),
      );
      await flush();
    };
    await show('a');
    expect(q('deletion-banner')?.textContent).toContain('Акаунт буде видалено 25 грудня 2026');
    act(() => q('deletion-cancel')?.click());
    await flush();
    expect(q('deletion-banner')?.textContent).toContain("Немає зв'язку");
    act(() => q('deletion-cancel')?.click());
    await flush();
    expect(q('deletion-banner')).toBeNull();
    await show('b');
    expect(q('deletion-banner')).toBeNull();
  });
});
