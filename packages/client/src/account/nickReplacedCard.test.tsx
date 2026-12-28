// @vitest-environment jsdom
/** Spec §25 З514: the hub card and «Профіль» name the rule the replaced nick broke. */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { NickEdit } from '../profile/NickEdit.tsx';
import { ModerationNotice } from './ModerationNotice.tsx';
import { markNickPicked } from './nickReplaced.ts';

vi.mock('../app/endpoint.ts', () => ({
  ENDPOINT: 'http://test',
  TOKENS: { get: async () => 'tok', set: async () => undefined, clear: async () => undefined },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const AT = '2027-04-01T10:00:00.000Z';
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  localStorage.clear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const show = async (node: (f: typeof fetch) => ReactNode, body: unknown): Promise<void> => {
  act(() => root.unmount());
  root = createRoot(host);
  act(() =>
    root.render(<I18nProvider locale="uk">{node(async () => Response.json(body))}</I18nProvider>),
  );
  for (let i = 0; i < 4; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};
const hub = (body: unknown) => show((f) => <ModerationNotice fetchFn={f} />, body);
const profile = (body: unknown) =>
  show((f) => <NickEdit nick="Лис" onChanged={() => {}} fetchFn={f} />, body);
const text = (id: string) => host.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;

it('both places name the rule; an old server or an unknown rule gives the general reason', async () => {
  const body = { policy: {}, nickReplacedAt: AT, nickReplacedRule: 'staff' };
  await hub(body);
  expect(text('nick-replaced-card')).toMatch(/Причина: нік видавав себе за нашу команду.*@/s);
  await profile(body);
  expect(text('nick-replaced')).toContain('Причина: нік видавав себе за нашу команду');
  await hub({ policy: {}, nickReplacedAt: AT });
  expect(text('nick-replaced-card')).toContain('Причина: нік порушував правила гри');
  await hub({ policy: {}, nickReplacedAt: AT, nickReplacedRule: 'new' });
  expect(text('nick-replaced-card')).toContain('Причина: нік порушував правила гри');
});

it('«Зрозуміло» closes the hub card for good, the profile keeps its note; a next replacement shows', async () => {
  await hub({ policy: {}, nickReplacedAt: AT, nickReplacedRule: 'ad' });
  act(() => host.querySelector<HTMLElement>('[data-testid="nick-replaced-ok"]')?.click());
  expect(text('nick-replaced-card')).toBeNull();
  await hub({ policy: {}, nickReplacedAt: AT, nickReplacedRule: 'ad' });
  expect(text('nick-replaced-card')).toBeNull();
  await profile({ policy: {}, nickReplacedAt: AT, nickReplacedRule: 'ad' });
  expect(text('nick-replaced')).toContain('реклама в ніку');
  await hub({ policy: {}, nickReplacedAt: '2027-04-09T10:00:00.000Z', nickReplacedRule: 'name' });
  expect(text('nick-replaced-card')).toContain('чуже ім’я або бренд');
});

it('a player who already picked a new nick gets no card', async () => {
  markNickPicked(AT);
  await hub({ policy: {}, nickReplacedAt: AT, nickReplacedRule: 'insult' });
  expect(text('nick-replaced-card')).toBeNull();
});
