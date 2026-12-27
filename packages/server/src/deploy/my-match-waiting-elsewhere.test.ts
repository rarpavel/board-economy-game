/**
 * Network audit r3 M1: during a deploy a waiting room of the old slot is found from the new one, and the hub is told
 * it is a waiting room («Твоя кімната ще чекає»), not a match.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { handleMyMatch } from '../profile.ts';
import { askPeerReturn, type PeerReturn } from './forward.ts';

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
  elsewhere: ((u: string, a: string) => Promise<PeerReturn | null>) | null,
  waitingHere = false,
): Promise<string> {
  const s = createServer((req, res) => {
    void handleMyMatch(
      auth,
      () => local,
      req,
      res,
      elsewhere,
      () => waitingHere,
    );
  });
  servers.push(s);
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}/api/me/match`;
}

const ask = async (url: string): Promise<unknown> =>
  (await fetch(url, { headers: { authorization: 'Bearer t' } })).json();

describe('a waiting room on the other slot', () => {
  it('the peer says waiting, and this slot passes it on', async () => {
    const peer = await serve('room-old', null, true);
    expect(await ask(peer)).toEqual({ matchId: 'room-old', waiting: true });
    const port = Number(new URL(peer).port);
    const fetchFn = ((input: string, init: RequestInit) =>
      fetch(input.replace('server-a', '127.0.0.1'), init)) as typeof fetch;
    const viaPeer = askPeerReturn(port, fetchFn);
    expect(await viaPeer('server-a', 'Bearer t')).toEqual({ matchId: 'room-old', waiting: true });
    const here = await serve(null, (_u, a) => viaPeer('server-a', a));
    expect(await ask(here)).toEqual({ matchId: 'room-old', waiting: true });
  });

  it('a match on the peer stays a match', async () => {
    const here = await serve(null, () => Promise.resolve({ matchId: 'm-old', waiting: false }));
    expect(await ask(here)).toEqual({ matchId: 'm-old' });
  });
});
