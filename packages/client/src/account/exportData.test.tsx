// @vitest-environment jsdom
/** Safety audit r2 H1 (D338): «Завантажити мої дані» downloads the copy as a file, or says it failed. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { AccountApi } from '../net/account.ts';
import { AccountSection } from './AccountSection.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  URL.createObjectURL = vi.fn(() => 'blob:copy');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

function api(exportStatus: number): { api: AccountApi; paths: string[] } {
  const paths: string[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (url) => {
    const u = String(url);
    paths.push(u);
    if (u.endsWith('/api/account/export'))
      return exportStatus === 200
        ? new Response('{"user":{}}', { status: 200 })
        : new Response(null, { status: exportStatus });
    if (u.endsWith('/api/auth/get-session'))
      return Response.json({ user: { isAnonymous: true, deletionAt: null } });
    return Response.json({});
  });
  return { api: new AccountApi('', { get: async () => 'tok' } as never, fetchFn), paths };
}

async function render(a: AccountApi): Promise<void> {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <AccountSection api={a} providers={[]} />
      </I18nProvider>,
    ),
  );
  for (let i = 0; i < 8; i++) await act(async () => Promise.resolve());
}

it('a guest downloads the copy as rollisle-data.json', async () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const { api: a, paths } = api(200);
  await render(a);
  const button = host.querySelector<HTMLButtonElement>('[data-testid="account-export"]');
  expect(button?.textContent).toBe('Завантажити мої дані');
  await act(async () => button?.click());
  for (let i = 0; i < 4; i++) await act(async () => Promise.resolve());
  expect(paths.some((p) => p.endsWith('/api/account/export'))).toBe(true);
  expect(click).toHaveBeenCalledTimes(1);
});

it('a refusal (too many copies) says so instead of downloading', async () => {
  const { api: a } = api(429);
  await render(a);
  await act(async () =>
    host.querySelector<HTMLButtonElement>('[data-testid="account-export"]')?.click(),
  );
  for (let i = 0; i < 4; i++) await act(async () => Promise.resolve());
  expect(host.querySelector('[data-testid="export-line"]')?.textContent).toBe(
    'Не вдалося завантажити. Спробуй пізніше',
  );
});
