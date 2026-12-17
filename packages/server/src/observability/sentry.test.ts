/** Sentry without personal data (#74 decisions 2 and 4): the scrub rules and the ops events over a fake transport. */
import { createTransport, type ErrorEvent } from '@sentry/node';
import { afterEach, describe, expect, it } from 'vitest';
import {
  closeSentry,
  flushSentry,
  initSentry,
  reportError,
  reportOps,
  scrubBreadcrumb,
  scrubEvent,
} from './sentry.ts';

const TOKEN = 'kQ9vX2mL7pR4tY8wZ1aB3cD5eF6gH0jK';
const MATCH_ID = '6f1c2a7e-0000-4000-8000-000000000074';

describe('scrubEvent (#74 decision 2)', () => {
  it('drops headers, cookies, query strings, IPs, the user, tokens, room codes and game payloads', () => {
    const event: ErrorEvent = {
      type: undefined,
      message: `join failed for Bearer ${TOKEN}`,
      user: { id: 'u1', ip_address: '203.0.113.7', email: 'a@b.c', username: 'Оля' },
      request: {
        method: 'POST',
        url: `https://api.example/api/auth/sign-in?token=${TOKEN}&code=K7MQ`,
        headers: { authorization: `Bearer ${TOKEN}`, 'fly-client-ip': '203.0.113.7' },
        cookies: { session: TOKEN },
        query_string: `token=${TOKEN}`,
        data: { state: { deck: [1, 2, 3] } },
      },
      exception: { values: [{ type: 'Error', value: `seat token ${TOKEN} refused` }] },
      extra: {
        matchId: MATCH_ID,
        state: { deck: [5, 9] },
        snapshot: '{}',
        action: { type: 'ROLL' },
        nested: { seatToken: TOKEN, code: 'K7MQ', ok: 1 },
      },
      contexts: { room: { journal: [], phase: 'playing', ip: '203.0.113.7' } },
      tags: { where: 'action handler', code: 'K7MQ' },
      breadcrumbs: [
        { category: 'console', message: `match ${MATCH_ID}: storage write failed` },
        { category: 'http', data: { url: `https://x/y?token=${TOKEN}`, method: 'GET' } },
      ],
    };
    const out = scrubEvent(event);
    const text = JSON.stringify(out);
    for (const secret of [TOKEN, '203.0.113.7', 'a@b.c', 'Оля', 'K7MQ', 'deck', 'ROLL', 'journal'])
      expect(text).not.toContain(secret);
    expect(out.user).toBeUndefined();
    expect(out.request).toEqual({ method: 'POST', url: 'https://api.example/api/auth/sign-in' });
    // Match ids identify no person and help debugging.
    expect(out.extra?.['matchId']).toBe(MATCH_ID);
    expect(out.extra?.['nested']).toEqual({ ok: 1 });
    expect(out.contexts?.['room']).toEqual({ phase: 'playing' });
    expect(out.tags).toEqual({ where: 'action handler' });
    expect(out.breadcrumbs).toEqual([
      { category: 'http', data: { url: 'https://x/y', method: 'GET' } },
    ]);
    // The input is not changed.
    expect(event.user?.id).toBe('u1');
  });

  it('console breadcrumbs never go; others keep their category', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'x' })).toBeNull();
    expect(scrubBreadcrumb({ category: 'fetch', message: `Bearer ${TOKEN}` })).toEqual({
      category: 'fetch',
      message: 'Bearer [redacted]',
    });
  });
});

describe('reporting (#74 decision 4)', () => {
  afterEach(async () => {
    await closeSentry();
  });

  function fakeTransport(sent: string[]) {
    return (options: Parameters<typeof createTransport>[0]) =>
      createTransport(options, (req) => {
        sent.push(typeof req.body === 'string' ? req.body : new TextDecoder().decode(req.body));
        return Promise.resolve({ statusCode: 200 });
      });
  }

  it('does nothing before init (no SENTRY_DSN)', async () => {
    expect(() => {
      reportOps('storage.paused');
      reportError('action handler', new Error('x'));
    }).not.toThrow();
    await expect(flushSentry()).resolves.toBeUndefined();
  });

  it('ops events and caught errors are sent, scrubbed', async () => {
    const sent: string[] = [];
    initSentry({ dsn: 'https://public@o0.ingest.sentry.io/0', transport: fakeTransport(sent) });
    reportOps('match.abandoned');
    reportOps('storage.paused');
    reportOps('journal.conflict');
    reportError('action handler', new Error(`bad token ${TOKEN}`));
    await flushSentry();
    const all = sent.join('\n');
    expect(all).toContain('"match.abandoned"');
    expect(all).toContain('"storage.paused"');
    expect(all).toContain('"journal.conflict"');
    expect(all).toContain('"level":"error"');
    expect(all).toContain('"where":"action handler"');
    expect(all).not.toContain(TOKEN);
  });
});
