/**
 * Safety audit r2 H1 and M3 (D338, D339) on Postgres: «Завантажити мої дані» gives the signed-in player their copy,
 * a guest or a Google account too; the copy names no reporter (no operator text, no closed reports).
 */
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { moderationLog, users } from '../db/schema.ts';
import { handleAccountExport } from './export-http.ts';

let h: DbHandle;
let server: Server;
let url: string;
/** The session the fake auth answers with: a user id, or null for no session. */
let signedIn: { id: string; deletionAt?: Date } | null = null;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  const auth = {
    api: { getSession: async () => (signedIn === null ? null : { user: signedIn }) },
  } as unknown as GameAuth;
  const hits = new Map<string, number>();
  const limits = {
    hit: async (key: string, _w: number, max: number) => {
      const n = (hits.get(key) ?? 0) + 1;
      hits.set(key, n);
      return { allowed: n <= max, retryAfterMs: 1000 };
    },
    peek: async () => ({ allowed: true, retryAfterMs: 0 }),
  };
  server = createServer((req, res) => void handleAccountExport(auth, h.db, limits, req, res));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/account/export`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await h.close();
});

async function user(over: Partial<typeof users.$inferInsert> = {}): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'Лис', ...over });
  return id;
}

it('a guest downloads their own copy; without a session it is 401', async () => {
  const guest = await user({ isAnonymous: true });
  signedIn = null;
  expect((await fetch(url)).status).toBe(401);
  signedIn = { id: guest };
  const r = await fetch(url);
  expect(r.status).toBe(200);
  expect(r.headers.get('content-disposition')).toContain('attachment');
  const body = (await r.json()) as { user?: { id?: string } };
  expect(JSON.stringify(body)).toContain(guest);
  expect(JSON.stringify(body)).not.toContain('example.invalid');
});

it('moderation shows the decision and its end, never the operator text or a closed report', async () => {
  const me = await user({ isAnonymous: false, email: `m-${randomUUID()}@example.com` });
  await h.db.insert(moderationLog).values([
    { actor: 'op', targetUser: me, action: 'reset-nick', reason: 'скаржився Тарас' },
    { actor: 'op', targetUser: me, action: 'close-report', reason: 'actioned: Тарас' },
  ]);
  signedIn = { id: me };
  const text = await (await fetch(url)).text();
  expect(text).toContain('reset-nick');
  expect(text).not.toContain('close-report');
  expect(text).not.toContain('Тарас');
  expect(text).not.toContain('"op"');
});

it('a few copies an hour; a player waiting for deletion gets 403', async () => {
  const me = await user();
  signedIn = { id: me };
  const codes: number[] = [];
  for (let i = 0; i < 6; i++) codes.push((await fetch(url)).status);
  expect(codes).toEqual([200, 200, 200, 200, 200, 429]);
  signedIn = { id: me, deletionAt: new Date() };
  expect((await fetch(url)).status).toBe(403);
  expect((await fetch(url, { method: 'POST' })).status).toBe(405);
});
