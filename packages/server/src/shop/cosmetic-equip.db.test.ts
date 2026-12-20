/** #112 decision 4: a successful equip in «Профіль → Вигляд» tracks `cosmetic_equip`; a refused one tracks nothing. */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Analytics } from '../analytics/analytics.ts';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { catalogueOf, SHOP_ITEMS } from './catalogue.ts';
import { handleShop } from './http.ts';
import { grantLevelRewards } from './rewards.ts';

const catalogue = catalogueOf(SHOP_ITEMS);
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
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'p', isAnonymous: false });
  return id;
}

async function put(id: string, analytics: Analytics, slot: string, itemId: string | null) {
  const req = Readable.from([Buffer.from(JSON.stringify({ slot, itemId }))]);
  Object.assign(req, {
    method: 'PUT',
    url: '/api/profile/appearance',
    headers: { authorization: 'Bearer x' },
  });
  let status = 0;
  const res = {
    headersSent: false,
    writeHead(s: number) {
      status = s;
      return this;
    },
    end() {},
  };
  const auth = {
    api: { getSession: () => Promise.resolve({ user: { id, isAnonymous: false } }) },
  } as unknown as GameAuth;
  await handleShop(
    { auth, db: h.db, catalogue, shopEnabled: false, providers: [], analytics },
    req as unknown as IncomingMessage,
    res as unknown as ServerResponse,
  );
  return status;
}

describe('cosmetic_equip', () => {
  it('tracks owned items by the event slot; not a refusal, the standard look or a pawn set', async () => {
    const tracked: string[] = [];
    const analytics: Analytics = {
      track: (userId, name, props) => {
        tracked.push(`${userId}:${name}:${JSON.stringify(props)}`);
        return Promise.resolve();
      },
      pid: () => '',
    };
    const a = await user();
    await grantLevelRewards(h.db, a, 5);
    expect(await put(a, analytics, 'pawnColor', 'pawnColor.mint')).toBe(200);
    expect(await put(a, analytics, 'frame', 'frame.rope')).toBe(403);
    expect(await put(a, analytics, 'title', null)).toBe(200);
    expect(await put(a, analytics, 'pawnSet', 'pawnSet.island-crafts')).toBe(200);
    expect(tracked).toEqual([`${a}:cosmetic_equip:{"slot":"color","item_id":"color.mint"}`]);
  });
});
