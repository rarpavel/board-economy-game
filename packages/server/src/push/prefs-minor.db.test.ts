/** #120 decision 7: `GET|PUT /api/push/prefs` tell the client the player is 13–17, so it hides the push offer card. */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { handlePush } from './http.ts';

const NOW = new Date('2027-01-12T10:00:00Z');
const minors = new Map<string, Date>();
const auth = {
  api: {
    getSession: ({ headers }: { headers: Headers }) => {
      const id = headers.get('authorization')?.replace(/^Bearer /, '');
      return Promise.resolve(
        id === undefined ? null : { user: { id, minorUntil: minors.get(id) ?? null } },
      );
    },
  },
} as unknown as GameAuth;

let h: DbHandle;
let server: Server;
let base = '';
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  server = createServer((req, res) => {
    void handlePush({ auth, db: h.db, limits: null, publicKey: 'BKey', now: () => NOW }, req, res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await h.close();
});

async function user(minorUntil: Date | null): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'p', minorUntil });
  if (minorUntil !== null) minors.set(id, minorUntil);
  return id;
}

const call = (id: string, method: string, body?: unknown) =>
  fetch(`${base}/api/push/prefs`, {
    method,
    headers: { authorization: `Bearer ${id}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }).then((r) => r.json() as Promise<Record<string, unknown>>);

describe('push prefs: minor flag (#120 decision 7, D191)', () => {
  it('13–17 get minor: true on GET and PUT; adults and former minors get no field', async () => {
    const teen = await user(new Date('2029-01-01T00:00:00Z'));
    expect(await call(teen, 'GET')).toMatchObject({ minor: true, friends: true });
    expect(await call(teen, 'PUT', { weekly: false })).toMatchObject({
      minor: true,
      weekly: false,
    });
    const adult = await user(null);
    expect('minor' in (await call(adult, 'GET'))).toBe(false);
    const grown = await user(new Date('2026-01-01T00:00:00Z'));
    expect('minor' in (await call(grown, 'PUT', { friends: false }))).toBe(false);
  });
});
