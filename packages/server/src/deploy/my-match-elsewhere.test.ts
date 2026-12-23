/**
 * Network audit r2 N1: during a deploy the hub's `GET /api/me/match` reaches the new slot while the match plays on the
 * old one; the new slot asks the old one, which answers from its own rooms only.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { handleMyMatch } from '../profile.ts';
import { askPeerMatch } from './forward.ts';
import { FORWARDED_HEADER } from './routing.ts';

const auth = {
  api: {
    getSession: ({ headers }: { headers: Headers }) =>
      Promise.resolve(headers.get('authorization') === 'Bearer t' ? { user: { id: 'u1' } } : null),
  },
} as unknown as GameAuth;

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise((r) => s.close(r))));
});

async function serve(
  local: string | null,
  elsewhere: ((userId: string, authorization: string) => Promise<string | null>) | null,
): Promise<string> {
  const s = createServer((req, res) => {
    void handleMyMatch(auth, () => local, req, res, elsewhere);
  });
  servers.push(s);
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}/api/me/match`;
}

async function ask(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const res = await fetch(url, { headers: { authorization: 'Bearer t', ...headers } });
  return res.json();
}

describe('GET /api/me/match across server slots', () => {
  it('asks elsewhere with the session when this process has no match of the user', async () => {
    const elsewhere = vi.fn(() => Promise.resolve('m-old'));
    expect(await ask(await serve(null, elsewhere))).toEqual({ matchId: 'm-old' });
    expect(elsewhere).toHaveBeenCalledWith('u1', 'Bearer t');
  });

  it('a local match wins and nothing else is asked', async () => {
    const elsewhere = vi.fn(() => Promise.resolve('m-old'));
    expect(await ask(await serve('m-here', elsewhere))).toEqual({ matchId: 'm-here' });
    expect(elsewhere).not.toHaveBeenCalled();
  });

  it('a request forwarded by the peer is answered from this process only (no loop)', async () => {
    const elsewhere = vi.fn(() => Promise.resolve('m-old'));
    expect(await ask(await serve(null, elsewhere), { [FORWARDED_HEADER]: '1' })).toEqual({
      matchId: null,
    });
    expect(elsewhere).not.toHaveBeenCalled();
  });

  it('askPeerMatch reaches the peer’s route with the session, marked as forwarded', async () => {
    const peerUrl = await serve('m-peer', null);
    const port = Number(new URL(peerUrl).port);
    const seen: Request[] = [];
    const fetchFn = ((input: string, init: RequestInit) => {
      seen.push(new Request(input, init));
      return fetch(input.replace('server-a', '127.0.0.1'), init);
    }) as typeof fetch;
    expect(await askPeerMatch(port, fetchFn)('server-a', 'Bearer t')).toBe('m-peer');
    expect(seen[0]?.url).toBe(`http://server-a:${port}/api/me/match`);
    expect(seen[0]?.headers.get(FORWARDED_HEADER)).toBe('1');
  });

  it('askPeerMatch answers null when the peer is down or refuses, and never asks a bad host', async () => {
    const down = (() => Promise.reject(new Error('ECONNREFUSED'))) as unknown as typeof fetch;
    expect(await askPeerMatch(1, down)('server-a', 'Bearer t')).toBeNull();
    const refused = (() =>
      Promise.resolve(new Response('', { status: 401 }))) as unknown as typeof fetch;
    expect(await askPeerMatch(1, refused)('server-a', 'Bearer t')).toBeNull();
    const never = vi.fn() as unknown as typeof fetch;
    expect(await askPeerMatch(1, never)('evil.example:80/x?', 'Bearer t')).toBeNull();
    expect(never).not.toHaveBeenCalled();
  });
});
