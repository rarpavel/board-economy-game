import { describe, expect, it, vi } from 'vitest';
import { changeNick } from './profile.ts';

const reply = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe('changeNick', () => {
  it('sends the bearer, the request and the language; returns the server nick', async () => {
    const fetchFn = reply(200, { nick: 'Бухта 1234' });
    expect(await changeNick('http://s', 'tok', { reroll: true }, 'uk', fetchFn)).toEqual({
      ok: true,
      nick: 'Бухта 1234',
    });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://s/api/profile/nick');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok', 'Accept-Language': 'uk' });
    expect(init.body).toBe('{"reroll":true}');
  });

  it('maps refusals', async () => {
    expect(
      await changeNick('s', 't', { nick: 'x' }, 'en', reply(400, { error: 'denied' })),
    ).toEqual({ ok: false, error: 'denied' });
    expect(
      await changeNick('s', 't', { nick: '' }, 'en', reply(400, { error: 'invalid' })),
    ).toEqual({ ok: false, error: 'invalid' });
    expect(
      await changeNick('s', 't', { reroll: true }, 'en', reply(429, { retryAfterMs: 5 })),
    ).toEqual({ ok: false, error: 'rate' });
    expect(await changeNick('s', 't', { reroll: true }, 'en', reply(500, null))).toEqual({
      ok: false,
      error: 'failed',
    });
  });

  it('a network failure is a failure, not a throw', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('offline');
    });
    expect(await changeNick('s', 't', { reroll: true }, 'en', fetchFn)).toEqual({
      ok: false,
      error: 'failed',
    });
  });
});
