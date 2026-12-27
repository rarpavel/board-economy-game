// @vitest-environment jsdom
/** Safety audit r1 M4 (D335): after moderation replaced the nick, «Профіль» says why and where to ask. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { NickEdit } from './NickEdit.tsx';

vi.mock('../app/endpoint.ts', () => ({
  ENDPOINT: 'http://test',
  TOKENS: { get: async () => 'tok', set: async () => undefined, clear: async () => undefined },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
  localStorage.clear();
});
const flush = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};
const show = async (body: unknown): Promise<void> => {
  const fetchFn = vi.fn<typeof fetch>(async () => Response.json(body));
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <NickEdit nick="Водоспад 8877" onChanged={() => {}} fetchFn={fetchFn} />
      </I18nProvider>,
    ),
  );
  await flush();
};

it('a replaced nick: the note names moderation and the support address', async () => {
  await show({ policy: {}, nickReplacedAt: '2027-04-01T10:00:00.000Z' });
  const note = host.querySelector('[data-testid="nick-replaced"]')?.textContent ?? '';
  expect(note).toContain('Нік замінила модерація');
  expect(note).toContain('@');
});

it('no note without a replacement', async () => {
  await show({ policy: {} });
  expect(host.querySelector('[data-testid="profile-nick"]')?.textContent).toBe('Водоспад 8877');
  expect(host.querySelector('[data-testid="nick-replaced"]')).toBeNull();
});

it('the note goes once the player picks a nick of their own, and stays gone on this device', async () => {
  const at = '2027-04-01T10:00:00.000Z';
  const fetchFn = vi.fn<typeof fetch>(async (url) =>
    String(url).endsWith('/api/profile/nick')
      ? Response.json({ nick: 'Мій нік' })
      : Response.json({ policy: {}, nickReplacedAt: at }),
  );
  const render = (): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <NickEdit nick="Водоспад 8877" onChanged={() => {}} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
  render();
  await flush();
  expect(host.querySelector('[data-testid="nick-replaced"]')).not.toBeNull();
  await act(async () => host.querySelector<HTMLElement>('[data-testid="nick-edit"]')?.click());
  const input = host.querySelector<HTMLInputElement>('[data-testid="nick-edit-input"]');
  await act(async () => {
    if (input !== null) {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      set?.call(input, 'Мій нік');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  await act(async () => host.querySelector<HTMLElement>('[data-testid="nick-save"]')?.click());
  await flush();
  expect(host.querySelector('[data-testid="nick-replaced"]')).toBeNull();
  act(() => root.unmount());
  root = createRoot(host);
  render();
  await flush();
  expect(host.querySelector('[data-testid="nick-replaced"]')).toBeNull();
});
