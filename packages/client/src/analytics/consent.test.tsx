// @vitest-environment jsdom
/**
 * #100 decisions 4–5: the consent card on the hub (equal buttons, hidden during the solo fork) and «Приватність» in
 * Settings, which stops the events at once.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { AnalyticsSetting } from '../settings/AnalyticsSetting.tsx';
import { Analytics, CONSENT_KEY } from './analytics.ts';
import { ConsentCard } from './ConsentCard.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function server(initial: boolean) {
  let consent = initial;
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    if (String(url).endsWith('/api/profile/analytics-consent')) {
      if (init?.method === 'PUT') {
        consent = (JSON.parse(String(init.body)) as { consent: boolean }).consent;
        return new Response(null, { status: 204 });
      }
      return Response.json({ consent });
    }
    return new Response(null, { status: 204 });
  });
  const api = new Analytics({
    endpoint: 'https://s',
    tokens: { get: async () => 'tok' },
    storage: localStorage,
    platform: 'web',
    appVersion: 'dev',
    sessionId: 'sess-0123456789',
    locale: () => 'uk',
    fetchFn,
    schedule: () => undefined,
  });
  return { api, fetchFn, consent: () => consent };
}

describe('consent UI', () => {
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
    localStorage.clear();
  });
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 8; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
  };
  const render = (el: React.ReactNode) =>
    act(() => root.render(<I18nProvider locale="uk">{el}</I18nProvider>));
  const card = () => host.querySelector('[data-testid=consent-card]');

  it('only while pending and not during the fork; «Погодитися» saves, and events go from then on', async () => {
    const s = server(false);
    render(<ConsentCard api={s.api} />);
    expect(card()).toBeNull();
    act(() => s.api.beginOnboarding());
    expect(card()?.textContent).toContain('Допоможеш зробити гру кращою?');
    render(<ConsentCard api={s.api} hidden />);
    expect(card()).toBeNull();
    render(<ConsentCard api={s.api} />);
    const buttons = [...(card()?.querySelectorAll('button') ?? [])];
    expect(buttons.map((b) => b.textContent)).toEqual(['Погодитися', 'Не зараз']);
    // Equal weight: the same component and classes.
    expect(buttons[0]?.className).toBe(buttons[1]?.className);
    act(() => buttons[0]?.click());
    await flush();
    expect(s.consent()).toBe(true);
    expect(card()).toBeNull();
    s.api.track('onboarding_step', { step: 'nick', action: 'done' });
    await s.api.flush();
    expect(s.fetchFn.mock.calls.some(([u]) => String(u).endsWith('/api/events'))).toBe(true);
  });

  it('«Не зараз» closes the card and sends no event', async () => {
    const s = server(false);
    s.api.beginOnboarding();
    s.api.track('onboarding_step', { step: 'nick', action: 'done' });
    render(<ConsentCard api={s.api} />);
    act(() => card()?.querySelectorAll('button')[1]?.click());
    await flush();
    expect(card()).toBeNull();
    expect(s.fetchFn.mock.calls.map(([u]) => String(u))).toEqual([
      'https://s/api/counters/consent-later',
    ]);
  });

  it('Settings: «Приватність» turns the events off and on', async () => {
    const s = server(true);
    localStorage.setItem(CONSENT_KEY, 'granted');
    render(<AnalyticsSetting api={s.api} />);
    await flush();
    const box = () => host.querySelector<HTMLInputElement>('[data-testid=analytics-setting]');
    expect(host.querySelector('legend')?.textContent).toBe('Приватність');
    expect(box()?.checked).toBe(true);
    act(() => box()?.click());
    expect(s.api.consent()).toBe('declined');
    await flush();
    expect(s.consent()).toBe(false);
    expect(box()?.checked).toBe(false);
    act(() => box()?.click());
    await flush();
    expect(s.consent()).toBe(true);
    expect(s.api.consent()).toBe('granted');
    expect(box()?.checked).toBe(true);
    // Settings is not the card: no answer counter.
    expect(s.fetchFn.mock.calls.some(([u]) => String(u).includes('/api/counters/'))).toBe(false);
  });

  it('Settings: no row without a session answer', async () => {
    const api = new Analytics({
      endpoint: 'https://s',
      tokens: { get: async () => null },
      storage: localStorage,
      platform: 'web',
      appVersion: 'dev',
      sessionId: 'sess-0123456789',
      locale: () => 'uk',
    });
    render(<AnalyticsSetting api={api} />);
    await flush();
    expect(host.querySelector('[data-testid=privacy-settings]')).toBeNull();
  });
});
