import type { ErrorEvent } from '@sentry/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  reportCrash,
  resetClientSentryForTests,
  scrubClientEvent,
  scrubText,
  startClientSentry,
} from './sentry.ts';

describe('client Sentry scrubbing (#74)', () => {
  it('cuts tokens, emails and room codes from text, keeps UUIDs', () => {
    const id = '0b0f5a8e-3c55-4bb4-9a9e-0a1b2c3d4e5f';
    const s = scrubText(
      `room K7MQ2X token abcdefghijklmnopqrstuvwxyz012345 a@b.co Bearer xyz ${id}`,
    );
    expect(s).not.toMatch(/K7MQ2X|abcdefghij|a@b\.co|xyz/);
    expect(s).toContain(id);
  });

  it('drops user, extra, breadcrumbs, request details, unknown tags and contexts, frame locals', () => {
    const e = scrubClientEvent({
      type: undefined,
      message: 'join K7MQ2X failed',
      user: { id: 'u1', email: 'a@b.co', ip_address: '203.0.113.7' },
      extra: { state: { deck: [1, 2] } },
      breadcrumbs: [{ message: 'x' }],
      request: {
        url: 'https://play.example/r/K7MQ2X?t=secret',
        headers: { cookie: 'c', 'User-Agent': 'Mozilla/5.0 Test' },
      },
      tags: { boundary: 'react', roomCode: 'K7MQ2X' },
      contexts: { browser: { name: 'Chrome' }, state: { seat: 1 } },
      exception: {
        values: [
          {
            value: 'seatToken abcdefghijklmnopqrstuvwxyz0123',
            stacktrace: {
              frames: [{ abs_path: 'https://play.example/a.js?x=1', vars: { token: 't' } }],
            },
          },
        ],
      },
    } as unknown as ErrorEvent);
    const json = JSON.stringify(e);
    for (const bad of [
      'u1',
      'a@b.co',
      '203.0.113.7',
      'deck',
      'K7MQ2X',
      'secret',
      'cookie',
      'abcdefghij',
      '"vars"',
      '"seat"',
    ])
      expect(json).not.toContain(bad);
    expect(e.request).toEqual({
      url: 'https://play.example',
      headers: { 'User-Agent': 'Mozilla/5.0 Test' },
    });
    expect(e.tags).toEqual({ boundary: 'react' });
    expect(e.contexts).toEqual({ browser: { name: 'Chrome' } });
    expect(e.exception?.values?.[0]?.stacktrace?.frames?.[0]?.abs_path).toBe(
      'https://play.example/a.js',
    );
  });
});

describe('client Sentry switch (#74)', () => {
  afterEach(() => resetClientSentryForTests());

  it('without a DSN nothing loads and a crash report is a no-op', () => {
    const load = vi.fn();
    startClientSentry(undefined, undefined, load);
    startClientSentry('', undefined, load);
    reportCrash(new Error('x'));
    expect(load).not.toHaveBeenCalled();
  });

  it('with a DSN the SDK starts once and crashes go out tagged boundary:react', async () => {
    const start = vi.fn();
    const capture = vi.fn();
    const load = vi.fn(() => Promise.resolve({ start, capture }));
    startClientSentry('https://k@o0.ingest.sentry.io/1', 'abc', load);
    startClientSentry('https://k@o0.ingest.sentry.io/1', 'abc', load);
    const err = new Error('boom');
    reportCrash(err);
    await vi.waitFor(() => expect(capture).toHaveBeenCalledWith(err));
    expect(load).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ release: 'abc' }));
  });

  it('a failing SDK never throws into the app', async () => {
    startClientSentry('https://k@o0.ingest.sentry.io/1', undefined, () =>
      Promise.resolve({
        start: () => {
          throw new Error('init failed');
        },
        capture: vi.fn(),
      }),
    );
    expect(() => reportCrash(new Error('x'))).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
  });
});
