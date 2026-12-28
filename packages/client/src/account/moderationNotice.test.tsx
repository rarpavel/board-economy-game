// @vitest-environment jsdom
/** Spec §25 З509, З510: a suspended player reads why and until when; a reporter reads the outcome once. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ModerationNotice } from './ModerationNotice.tsx';

vi.mock('../app/endpoint.ts', () => ({
  ENDPOINT: 'http://test',
  TOKENS: { get: async () => 'tok', set: async () => undefined, clear: async () => undefined },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
const show = async (body: unknown): Promise<void> => {
  const fetchFn: typeof fetch = async () => Response.json(body);
  act(() => root.unmount());
  root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ModerationNotice fetchFn={fetchFn} />
      </I18nProvider>,
    ),
  );
  for (let i = 0; i < 4; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};
const text = (id: string) => host.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;

it('a suspension: the date, the reason and the address', async () => {
  await show({ policy: {}, suspension: { until: '2027-04-08T10:00:00.000Z', reason: 'behavior' } });
  expect(text('suspended-notice')).toMatch(/8 квітня 2027.*Причина: поведінка в партії.*@/s);
  await show({ policy: {}, suspension: { until: '2027-04-08T10:00:00.000Z', reason: 'new' } });
  expect(text('suspended-notice')).toContain('Причина: порушення правил гри');
});

it('an outcome shows until «Зрозуміло»; the next one shows again', async () => {
  const first = {
    policy: {},
    reportOutcome: { at: '2027-04-01T10:00:00.000Z', status: 'actioned' },
  };
  await show(first);
  expect(text('report-outcome')).toContain('порушення є');
  act(() => host.querySelector<HTMLElement>('[data-testid="report-outcome-ok"]')?.click());
  expect(text('report-outcome')).toBeNull();
  await show(first);
  expect(text('report-outcome')).toBeNull();
  await show({
    policy: {},
    reportOutcome: { at: '2027-04-02T10:00:00.000Z', status: 'dismissed' },
  });
  expect(text('report-outcome')).toContain('порушення правил не знайшли');
});

it('nothing decided: nothing shown', async () => {
  await show({ policy: {} });
  expect(host.textContent).toBe('');
});

it('a hub left open drops the card once the suspension is lifted', async () => {
  let body: object = { suspension: { until: '2027-04-08T10:00:00.000Z', reason: 'nick' } };
  const fetchFn: typeof fetch = async () => Response.json(body);
  const settle = async () => {
    for (let i = 0; i < 4; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
  };
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ModerationNotice fetchFn={fetchFn} />
      </I18nProvider>,
    ),
  );
  await settle();
  expect(text('suspended-notice')).not.toBeNull();
  body = {};
  document.dispatchEvent(new Event('visibilitychange'));
  await settle();
  expect(text('suspended-notice')).toBeNull();
});
