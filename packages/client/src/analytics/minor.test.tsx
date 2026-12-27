// @vitest-environment jsdom
/** D765 (spec §25 З505): 13–17 are never asked about statistics, and nothing of them stays on the device. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { AnalyticsSetting } from '../settings/AnalyticsSetting.tsx';
import { Analytics, BUFFER_KEY, CONSENT_KEY, OPEN_KEY } from './analytics.ts';
import { ConsentCard } from './ConsentCard.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function minorServer() {
  const calls: string[] = [];
  const api = new Analytics({
    endpoint: 'https://s',
    tokens: { get: async () => 'tok' },
    storage: localStorage,
    platform: 'web',
    appVersion: 'dev',
    sessionId: 'sess-0123456789',
    locale: () => 'uk',
    schedule: () => undefined,
    fetchFn: async (url, init) => {
      calls.push(`${init?.method ?? 'GET'} ${String(url).replace('https://s', '')}`);
      if (init?.method === 'PUT') return Response.json({ error: 'minor' }, { status: 403 });
      return Response.json({ consent: false, allowed: false });
    },
  });
  return { api, calls };
}

beforeEach(() => localStorage.clear());

it('the age step answered 13–17: no card, no events, no visit times, no counter', () => {
  const { api, calls } = minorServer();
  api.beginOnboarding();
  api.appOpen('direct');
  api.minor();
  api.track('onboarding_step', { step: 'nick', action: 'done' });
  expect(localStorage.getItem(BUFFER_KEY)).toBeNull();
  expect(localStorage.getItem(OPEN_KEY)).toBeNull();
  expect(calls).toEqual([]);
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ConsentCard api={api} />
      </I18nProvider>,
    ),
  );
  expect(host.querySelector('[data-testid=consent-card]')).toBeNull();
  act(() => root.unmount());
});

it('a device where a 13–17 player agreed before stops on launch, and Settings has no row', async () => {
  const { api, calls } = minorServer();
  localStorage.setItem(CONSENT_KEY, 'granted');
  await api.sync();
  expect(api.consent()).toBe('declined');
  expect(calls).toEqual(['GET /api/profile/analytics-consent']);
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <I18nProvider locale="uk">
        <AnalyticsSetting api={api} />
      </I18nProvider>,
    );
    await new Promise((r) => setTimeout(r, 0));
  });
  expect(host.querySelector('[data-testid=privacy-settings]')).toBeNull();
  act(() => root.unmount());
});

it('the card was open and a 13–17 account signed in: «Погодитися» is refused and the card goes', async () => {
  const { api, calls } = minorServer();
  api.beginOnboarding();
  expect(await api.agree(true)).toBe(false);
  expect(api.consent()).toBe('declined');
  expect(calls).toEqual(['PUT /api/profile/analytics-consent']);
});
