import type { ErrorEvent } from '@sentry/browser';
import { describe, expect, it } from 'vitest';
import { scrubClientEvent, scrubText } from './sentry.ts';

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
      request: { url: 'https://play.example/r/K7MQ2X?t=secret', headers: { cookie: 'c' } },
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
    expect(e.request).toEqual({ url: 'https://play.example' });
    expect(e.tags).toEqual({ boundary: 'react' });
    expect(e.contexts).toEqual({ browser: { name: 'Chrome' } });
    expect(e.exception?.values?.[0]?.stacktrace?.frames?.[0]?.abs_path).toBe(
      'https://play.example/a.js',
    );
  });
});
