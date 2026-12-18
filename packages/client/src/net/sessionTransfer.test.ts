import { describe, expect, it, vi } from 'vitest';
import { claimSession, normalizeTransferCode, requestTransferCode } from './sessionTransfer.ts';

const reply = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));
const offline = () =>
  vi.fn(async (): Promise<Response> => {
    throw new TypeError('offline');
  });

describe('normalizeTransferCode', () => {
  it('reads what the player typed as the server does', () => {
    expect(normalizeTransferCode(' ab3 4-7k ')).toBe('AB347K');
    expect(normalizeTransferCode('ABCDE')).toBeNull();
    expect(normalizeTransferCode('ABCDEFG')).toBeNull();
    // 0, 1, I, O and others are not in the room code alphabet.
    expect(normalizeTransferCode('ABCDE0')).toBeNull();
  });
});

describe('requestTransferCode', () => {
  it('sends the bearer and returns the code with its expiry', async () => {
    const fetchFn = reply(200, { code: 'AB347K', expiresAt: '2026-12-17T22:10:00.000Z' });
    expect(await requestTransferCode('http://s', 'tok', fetchFn)).toEqual({
      ok: true,
      code: 'AB347K',
      expiresAt: Date.parse('2026-12-17T22:10:00.000Z'),
    });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://s/api/session/transfer');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok' });
  });

  it('maps refusals and failures without throwing', async () => {
    expect(await requestTransferCode('s', 't', reply(429, { retryAfterMs: 1 }))).toEqual({
      ok: false,
      error: 'rate',
    });
    expect(await requestTransferCode('s', 't', reply(401, null))).toEqual({
      ok: false,
      error: 'ended',
    });
    expect(await requestTransferCode('s', 't', reply(200, { code: 'bad' }))).toEqual({
      ok: false,
      error: 'failed',
    });
    expect(await requestTransferCode('s', 't', offline())).toEqual({ ok: false, error: 'failed' });
  });
});

describe('claimSession', () => {
  it('sends only the code, no bearer, and returns the new token', async () => {
    const fetchFn = reply(200, { token: 'new' });
    expect(await claimSession('http://s', 'AB347K', fetchFn)).toEqual({ ok: true, token: 'new' });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://s/api/session/claim');
    expect(init.body).toBe('{"code":"AB347K"}');
    expect(init.headers).not.toHaveProperty('Authorization');
  });

  it('maps refusals and failures without throwing', async () => {
    expect(await claimSession('s', 'AB347K', reply(404, null))).toEqual({
      ok: false,
      error: 'notFound',
    });
    expect(await claimSession('s', 'AB347K', reply(400, null))).toEqual({
      ok: false,
      error: 'notFound',
    });
    expect(await claimSession('s', 'AB347K', reply(429, { retryAfterMs: 1 }))).toEqual({
      ok: false,
      error: 'rate',
    });
    expect(await claimSession('s', 'AB347K', reply(200, {}))).toEqual({
      ok: false,
      error: 'failed',
    });
    expect(await claimSession('s', 'AB347K', reply(200, { token: 'with space' }))).toEqual({
      ok: false,
      error: 'failed',
    });
    expect(await claimSession('s', 'AB347K', offline())).toEqual({ ok: false, error: 'failed' });
  });
});
