// @vitest-environment jsdom
/**
 * #100 decisions 4–6 (D244, D767): nothing is recorded before consent, events leave in order after it, and stop at once on
 * withdrawal; under 13 nothing of analytics stays on the device.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Analytics,
  appVersionOf,
  BUFFER_KEY,
  BUFFER_MAX,
  CONSENT_KEY,
  OPEN_KEY,
  RETURN_AFTER_MS,
} from './analytics.ts';

const HOUR = 60 * 60_000;
const SESSION = 'sess-0123456789';

function setup(answers: Partial<Record<string, number | object>> = {}) {
  let now = Date.UTC(2026, 11, 20, 10);
  const calls: { url: string; method: string; body: unknown; auth: string | null }[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    const path = url.replace('https://s', '');
    const headers = new Headers(init?.headers);
    calls.push({
      url: path,
      method: init?.method ?? 'GET',
      body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
      auth: headers.get('authorization'),
    });
    const a = answers[path];
    if (typeof a === 'object') return Response.json(a);
    return new Response(null, { status: a ?? 204 });
  });
  const scheduled: (() => void)[] = [];
  const a = new Analytics({
    endpoint: 'https://s',
    tokens: { get: async () => 'tok' },
    storage: localStorage,
    platform: 'web',
    appVersion: 'abc123',
    sessionId: SESSION,
    locale: () => 'uk',
    now: () => now,
    fetchFn,
    schedule: (fn) => void scheduled.push(fn),
  });
  return {
    a,
    calls,
    scheduled,
    tick: (ms: number) => {
      now += ms;
    },
  };
}

const step = (s: 'lang' | 'age' | 'nick') => ({ step: s, action: 'shown' }) as const;

beforeEach(() => localStorage.clear());

describe('before consent', () => {
  it('a device that never onboarded with consent keeps nothing', () => {
    const { a, calls } = setup();
    expect(a.consent()).toBe('unasked');
    a.track('onboarding_step', step('lang'));
    expect(localStorage.getItem(BUFFER_KEY)).toBeNull();
    expect(calls).toEqual([]);
  });

  it('onboarding records nothing on the device and sends nothing (D767)', async () => {
    const { a, calls } = setup();
    a.beginOnboarding();
    a.appOpen('direct');
    a.track('onboarding_step', step('lang'));
    a.track('onboarding_step', step('age'));
    await a.flush();
    expect(calls).toEqual([]);
    expect(Object.keys(localStorage)).toEqual([CONSENT_KEY]);
  });

  it('what an earlier version kept while the card waited goes on launch (D767)', () => {
    localStorage.setItem(CONSENT_KEY, 'pending');
    localStorage.setItem(BUFFER_KEY, '[{}]');
    localStorage.setItem(OPEN_KEY, '[1,1]');
    const { a } = setup();
    expect(a.consent()).toBe('pending');
    expect(Object.keys(localStorage)).toEqual([CONSENT_KEY]);
  });

  it('keeps at most 200 events of the last 24 hours', () => {
    const { a, tick } = setup({ '/api/events': 503 });
    localStorage.setItem(CONSENT_KEY, 'granted');
    a.track('onboarding_step', step('lang'));
    tick(25 * HOUR);
    for (let i = 0; i < BUFFER_MAX + 5; i += 1) a.track('onboarding_step', step('age'));
    const kept = JSON.parse(localStorage.getItem(BUFFER_KEY) ?? '[]') as {
      props: { step: string };
    }[];
    expect(kept).toHaveLength(BUFFER_MAX);
    expect(kept.every((e) => e.props.step === 'age')).toBe(true);
  });

  it('under 13: every analytics key is gone; one counter with the platform only', () => {
    const { a, calls } = setup();
    a.beginOnboarding();
    a.appOpen('direct');
    a.track('onboarding_step', step('lang'));
    a.ageBlocked();
    expect(Object.keys(localStorage).filter((k) => k.startsWith('rl.analytics'))).toEqual([]);
    a.track('onboarding_step', step('age'));
    expect(localStorage.getItem(BUFFER_KEY)).toBeNull();
    expect(calls).toEqual([
      {
        url: '/api/counters/age-gate-blocked',
        method: 'POST',
        body: { platform: 'web' },
        auth: null,
      },
    ]);
  });

  it('without a given consent not even visit times are kept', () => {
    const { a } = setup();
    a.appOpen('direct');
    expect(localStorage.getItem(OPEN_KEY)).toBeNull();
  });

  it('server-only events are never buffered', () => {
    const { a } = setup();
    localStorage.setItem(CONSENT_KEY, 'granted');
    a.track('game_end' as 'app_open', { is_new: true, days_since_last: null, entry: 'direct' });
    expect(localStorage.getItem(BUFFER_KEY)).toBeNull();
  });
});

describe('the consent card', () => {
  it('«Погодитися»: consent first, then only later events, in order with the common fields; the counter has only the platform', async () => {
    const { a, calls, tick } = setup();
    a.beginOnboarding();
    a.track('onboarding_step', step('nick'));
    expect(await a.agree(true)).toBe(true);
    expect(a.consent()).toBe('granted');
    expect(calls.some((c) => c.url === '/api/events')).toBe(false);
    a.track('onboarding_step', step('lang'));
    tick(1000);
    a.track('onboarding_step', step('age'));
    await a.flush();
    const put = calls.find((c) => c.url === '/api/profile/analytics-consent');
    expect(put).toMatchObject({ method: 'PUT', body: { consent: true }, auth: 'Bearer tok' });
    const counter = calls.find((c) => c.url === '/api/counters/consent-granted');
    expect(counter).toMatchObject({ method: 'POST', body: { platform: 'web' }, auth: null });
    const events = calls.find((c) => c.url === '/api/events');
    const sent = (events?.body as { events: { props: { step: string }; ts: number }[] }).events;
    expect(sent.map((e) => e.props.step)).toEqual(['lang', 'age']);
    expect(sent[0]).toMatchObject({
      name: 'onboarding_step',
      session_id: SESSION,
      platform: 'web',
      app_version: 'abc123',
      locale: 'uk',
    });
    expect(sent.map((e) => e.ts - (sent[0]?.ts ?? 0))).toEqual([0, 1000]);
    expect(localStorage.getItem(BUFFER_KEY)).toBeNull();
    expect(calls.findIndex((c) => c.url === '/api/events')).toBeGreaterThan(
      calls.findIndex((c) => c.url === '/api/profile/analytics-consent'),
    );
  });

  it('the consent is not saved: nothing leaves and the card stays', async () => {
    const { a, calls } = setup({ '/api/profile/analytics-consent': 503 });
    a.beginOnboarding();
    a.track('onboarding_step', step('lang'));
    expect(await a.agree(true)).toBe(false);
    expect(a.consent()).toBe('pending');
    expect(calls.map((c) => c.url)).toEqual(['/api/profile/analytics-consent']);
  });

  it('«Не зараз»: nothing is kept, only the anonymous counter goes', () => {
    const { a, calls } = setup();
    a.beginOnboarding();
    a.track('onboarding_step', step('lang'));
    a.later();
    expect(a.consent()).toBe('declined');
    expect(localStorage.getItem(BUFFER_KEY)).toBeNull();
    expect(calls).toEqual([
      { url: '/api/counters/consent-later', method: 'POST', body: { platform: 'web' }, auth: null },
    ]);
    a.track('onboarding_step', step('nick'));
    expect(localStorage.getItem(BUFFER_KEY)).toBeNull();
  });
});

describe('after consent', () => {
  it('waits a minute between batches and sends ≤50 at once', async () => {
    const { a, calls, scheduled } = setup();
    localStorage.setItem(CONSENT_KEY, 'granted');
    a.track('onboarding_step', step('nick'));
    expect(calls).toEqual([]);
    expect(scheduled).toHaveLength(1);
    for (let i = 0; i < 60; i += 1) a.track('onboarding_step', step('nick'));
    await a.flush();
    const batches = calls.filter((c) => c.url === '/api/events');
    expect(batches.map((b) => (b.body as { events: unknown[] }).events.length)).toEqual([50, 11]);
  });

  it('a failed send keeps the events; a refused batch is dropped', async () => {
    const { a, calls } = setup({ '/api/events': 503 });
    localStorage.setItem(CONSENT_KEY, 'granted');
    a.track('onboarding_step', step('nick'));
    await a.flush();
    expect(JSON.parse(localStorage.getItem(BUFFER_KEY) ?? '[]')).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });

  it('403 noConsent (withdrawn elsewhere) stops and wipes', async () => {
    const { a } = setup({ '/api/events': 403 });
    localStorage.setItem(CONSENT_KEY, 'granted');
    a.track('onboarding_step', step('nick'));
    await a.flush();
    expect(a.consent()).toBe('declined');
    expect(localStorage.getItem(BUFFER_KEY)).toBeNull();
  });

  it('withdrawal stops events at once, even before the server answers', async () => {
    const { a, calls } = setup({ '/api/profile/analytics-consent': 503 });
    localStorage.setItem(CONSENT_KEY, 'granted');
    a.track('onboarding_step', step('nick'));
    expect(await a.withdraw()).toBe(false);
    a.track('onboarding_step', step('nick'));
    await a.flush();
    expect(calls.filter((c) => c.url === '/api/events')).toEqual([]);
    expect(localStorage.getItem(BUFFER_KEY)).toBeNull();
  });
});

describe('sync with the server', () => {
  it('consent kept by the account starts sending; a «Не зараз» here stays', async () => {
    const yes = { '/api/profile/analytics-consent': { consent: true } };
    const s1 = setup(yes);
    s1.a.beginOnboarding();
    await s1.a.sync();
    expect(s1.a.consent()).toBe('granted');
    s1.a.track('onboarding_step', step('lang'));
    await s1.a.flush();
    expect(s1.calls.some((c) => c.url === '/api/events')).toBe(true);

    localStorage.clear();
    const s2 = setup(yes);
    localStorage.setItem(CONSENT_KEY, 'declined');
    await s2.a.sync();
    expect(s2.a.consent()).toBe('declined');
  });

  it('withdrawn on another device stops this one; a pending card keeps waiting', async () => {
    const no = { '/api/profile/analytics-consent': { consent: false } };
    const s1 = setup(no);
    localStorage.setItem(CONSENT_KEY, 'granted');
    await s1.a.sync();
    expect(s1.a.consent()).toBe('declined');

    localStorage.clear();
    const s2 = setup(no);
    s2.a.beginOnboarding();
    await s2.a.sync();
    expect(s2.a.consent()).toBe('pending');
  });
});

it('a slow server read does not undo a newer «Погодитися»', async () => {
  let release: (r: Response) => void = () => undefined;
  const a = new Analytics({
    endpoint: 'https://s',
    tokens: { get: async () => 'tok' },
    storage: localStorage,
    platform: 'web',
    appVersion: 'dev',
    sessionId: SESSION,
    locale: () => 'uk',
    schedule: () => undefined,
    fetchFn: async (input, init) => {
      if (String(input).endsWith('/analytics-consent') && init?.method !== 'PUT')
        return new Promise<Response>((r) => (release = r));
      return new Response(null, { status: 204 });
    },
  });
  a.beginOnboarding();
  const syncing = a.sync();
  await Promise.resolve();
  await a.agree(true);
  release(Response.json({ consent: false }));
  await syncing;
  expect(a.consent()).toBe('granted');
});

describe('app_open', () => {
  const opens = () =>
    (JSON.parse(localStorage.getItem(BUFFER_KEY) ?? '[]') as { name: string; props: object }[])
      .filter((e) => e.name === 'app_open')
      .map((e) => e.props);

  it('first launch, a reload, a return after 30 min, a return days later', () => {
    // The server does not answer, so the events stay where the test can read them.
    const { a, tick } = setup({ '/api/events': 503 });
    localStorage.setItem(CONSENT_KEY, 'granted');
    a.appOpen('invite');
    a.appOpen('direct');
    tick(5 * 60_000);
    a.appOpen('direct');
    a.hidden();
    tick(RETURN_AFTER_MS);
    a.appOpen('direct');
    expect(opens()).toEqual([
      { is_new: true, days_since_last: null, entry: 'invite' },
      { is_new: false, days_since_last: 0, entry: 'direct' },
    ]);
    a.hidden();
    tick(2 * 24 * HOUR);
    a.appOpen('direct');
    // The first two are past the 24-hour buffer by now.
    expect(opens()).toEqual([{ is_new: false, days_since_last: 2, entry: 'direct' }]);
    expect(localStorage.getItem(OPEN_KEY)).not.toBeNull();
  });
});

it('app_version fits the schema', () => {
  expect(appVersionOf(undefined)).toBe('dev');
  expect(appVersionOf('0123456789abcdef0123456789abcdef01234567')).toHaveLength(32);
  expect(appVersionOf('v1 / x')).toBe('v1x');
});
