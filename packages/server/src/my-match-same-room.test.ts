/**
 * Scenario audit r7 group 3 L-2 (spec §25 З446): `GET /api/me/match?code=` says when a friend's link leads into the
 * very match the player is in, so the hub sends them back to it instead of «Твоя партія ще йде…».
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { GameAuth } from './auth/auth.ts';
import { handleMyMatch } from './profile.ts';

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
  codeOf: ((id: string) => string | null) | null,
  waiting = false,
): Promise<string> {
  const s = createServer((req, res) => {
    void handleMyMatch(
      auth,
      () => local,
      req,
      res,
      null,
      () => waiting,
      null,
      codeOf,
    );
  });
  servers.push(s);
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}/api/me/match`;
}
const ask = async (url: string): Promise<unknown> =>
  (await fetch(url, { headers: { authorization: 'Bearer t' } })).json();

describe('GET /api/me/match?code=', () => {
  const codeOf = (id: string) => (id === 'm1' ? 'ABCD' : null);
  it('the match started from that code: sameRoom', async () => {
    const url = await serve('m1', codeOf);
    expect(await ask(`${url}?code=ABCD`)).toEqual({ matchId: 'm1', sameRoom: true });
    expect(await ask(`${url}?code=abcd`)).toEqual({ matchId: 'm1', sameRoom: true });
  });
  it('another code, no code, or a match of unknown code: the old answer', async () => {
    const url = await serve('m1', codeOf);
    expect(await ask(`${url}?code=WXYZ`)).toEqual({ matchId: 'm1' });
    expect(await ask(url)).toEqual({ matchId: 'm1' });
    expect(await ask(`${await serve('m2', codeOf)}?code=ABCD`)).toEqual({ matchId: 'm2' });
    expect(await ask(`${await serve('m1', null)}?code=ABCD`)).toEqual({ matchId: 'm1' });
  });
  it('a waiting room and no match keep their answers', async () => {
    expect(await ask(`${await serve('m1', codeOf, true)}?code=ABCD`)).toEqual({
      matchId: 'm1',
      waiting: true,
    });
    expect(await ask(`${await serve(null, codeOf)}?code=ABCD`)).toEqual({ matchId: null });
  });
});
