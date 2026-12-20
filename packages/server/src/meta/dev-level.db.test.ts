/** #112 e2e helper: `POST /dev/level` is off unless DEV_PROGRESS=1 outside production; on, it sets the level and grants its rewards. */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { entitlements, userProgress, users } from '../db/schema.ts';
import { devProgressFromEnv, handleDevLevel } from './dev-level.ts';

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'p', isAnonymous: true });
  return id;
}

interface Call {
  readonly enabled?: boolean;
  readonly nodeEnv?: string;
  readonly method?: string;
  readonly session?: string | null;
  readonly body?: unknown;
}

async function call(c: Call): Promise<number> {
  const req = Readable.from([Buffer.from(JSON.stringify(c.body ?? {}))]);
  Object.assign(req, { method: c.method ?? 'POST', url: '/dev/level', headers: {} });
  let status = 0;
  const res = {
    headersSent: false,
    writeHead(s: number) {
      status = s;
      return this;
    },
    end() {},
  };
  const session = c.session ?? null;
  const auth = {
    api: {
      getSession: () => Promise.resolve(session === null ? null : { user: { id: session } }),
    },
  } as unknown as GameAuth;
  await handleDevLevel(
    { enabled: c.enabled ?? true, nodeEnv: c.nodeEnv ?? 'test', auth, db: h.db },
    req as unknown as IncomingMessage,
    res as unknown as ServerResponse,
  );
  return status;
}

describe('dev level route', () => {
  it('is off by default and refuses production', () => {
    expect(devProgressFromEnv({})).toBe(false);
    expect(devProgressFromEnv({ DEV_PROGRESS: '1' })).toBe(true);
    expect(() => devProgressFromEnv({ DEV_PROGRESS: '1', NODE_ENV: 'production' })).toThrow();
  });

  it('answers 404 when off or in production, 401 without a session, 400 on a bad level', async () => {
    const a = await user();
    expect(await call({ enabled: false, session: a, body: { level: 7 } })).toBe(404);
    expect(await call({ nodeEnv: 'production', session: a, body: { level: 7 } })).toBe(404);
    expect(await call({ method: 'GET', session: a })).toBe(405);
    expect(await call({ body: { level: 7 } })).toBe(401);
    expect(await call({ session: a, body: { level: 31 } })).toBe(400);
    expect(await call({ session: a, body: { level: 7, extra: 1 } })).toBe(400);
    expect(await h.db.select().from(userProgress).where(eq(userProgress.userId, a))).toEqual([]);
  });

  it('sets the level and grants its rewards, idempotently', async () => {
    const a = await user();
    expect(await call({ session: a, body: { level: 7 } })).toBe(200);
    expect(await call({ session: a, body: { level: 7 } })).toBe(200);
    const [p] = await h.db.select().from(userProgress).where(eq(userProgress.userId, a));
    expect(p?.level).toBe(7);
    const rope = await h.db
      .select()
      .from(entitlements)
      .where(and(eq(entitlements.userId, a), eq(entitlements.itemId, 'frame.rope')));
    expect(rope).toHaveLength(1);
  });
});
