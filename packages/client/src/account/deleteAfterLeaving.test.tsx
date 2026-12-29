// @vitest-environment jsdom
/** Spec §25 З1091: a player who left a match for good is told when the account can be deleted, not only to leave. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { AccountApi } from '../net/account.ts';
import type { TokenStore } from '../net/token-store.ts';
import { DeleteAccount } from './DeleteAccount.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tokens: TokenStore = {
  get: async () => 'tok',
  set: async () => undefined,
  clear: async () => undefined,
};

describe('«Видалити акаунт» while a match goes on', () => {
  let host: HTMLDivElement;
  let root: Root;
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const refuse = async (response: Response): Promise<void> => {
    const api = new AccountApi(
      'http://s',
      tokens,
      vi.fn<typeof fetch>(async () => response),
    );
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <DeleteAccount api={api} guest={false} onCancel={() => undefined} />
        </I18nProvider>,
      ),
    );
    expect(q('delete-after-match')).toBeNull();
    act(() => q('delete-agree')?.click());
    act(() => q('delete-forever')?.click());
    for (let i = 0; i < 5; i++) await act(() => new Promise<void>((r) => setTimeout(r, 0)));
  };

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('says that the account can go once the match they left is over', async () => {
    await refuse(Response.json({ error: 'inMatch' }, { status: 409 }));
    expect(q('delete-after-match')?.textContent).toBe(
      'Якщо ти вже не в партії, видалити акаунт можна буде, щойно вона закінчиться',
    );
    // One live region that was there before the refusal: both lines are read aloud.
    expect(q('delete-after-match')?.closest('[role="status"]')).toBe(
      q('delete-line')?.closest('[role="status"]'),
    );
  });

  it('says nothing of a match when the server did not answer', async () => {
    await refuse(new Response(null, { status: 500 }));
    expect(q('delete-line')?.textContent).not.toBe('');
    expect(q('delete-after-match')).toBeNull();
  });
});
