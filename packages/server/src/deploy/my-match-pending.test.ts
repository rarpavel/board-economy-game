/**
 * Backlog D09 (spec §25 З457): no room answers for the user's match, but a live match another machine owns still holds
 * the seat (its slot is down): `GET /api/me/match` says `pending`, so a hub opened from scratch asks again a while.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { handleMyMatch } from '../profile.ts';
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
  held: ((userId: string) => Promise<boolean>) | null,
): Promise<string> {
  const s = createServer((req, res) => {
    void handleMyMatch(
      auth,
      () => local,
      req,
      res,
      null,
      () => false,
      null,
      null,
      held,
    );
  });
  servers.push(s);
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}/api/me/match`;
}

async function ask(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const res = await fetch(url, { headers: { authorization: 'Bearer t', ...headers } });
  return res.json();
}

describe('GET /api/me/match while another machine holds the match (D09)', () => {
  it('says pending when nothing answers but a live match elsewhere holds the seat', async () => {
    const held = vi.fn(() => Promise.resolve(true));
    expect(await ask(await serve(null, held))).toEqual({ matchId: null, pending: true });
    expect(held).toHaveBeenCalledWith('u1');
  });

  it('a match found answers as before, and nothing held is a plain null', async () => {
    const held = vi.fn(() => Promise.resolve(true));
    expect(await ask(await serve('m-here', held))).toEqual({ matchId: 'm-here' });
    expect(held).not.toHaveBeenCalled();
    expect(await ask(await serve(null, () => Promise.resolve(false)))).toEqual({ matchId: null });
  });

  it('a failed look-up and a forwarded request answer a plain null', async () => {
    expect(await ask(await serve(null, () => Promise.reject(new Error('db'))))).toEqual({
      matchId: null,
    });
    const held = vi.fn(() => Promise.resolve(true));
    expect(await ask(await serve(null, held), { [FORWARDED_HEADER]: '1' })).toEqual({
      matchId: null,
    });
    expect(held).not.toHaveBeenCalled();
  });
});
