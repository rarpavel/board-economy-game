/**
 * #109 decision 5 on a new device: onboarding made a guest; signing in there to an account that waits for its
 * deletion keeps the guest apart (no merge), gives the account's session, which carries `deletionAt`, and from
 * which «Скасувати видалення» works.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from '../auth/auth.ts';
import type { EmailSender } from '../auth/logins.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { handleAccountDeleteCancel } from './account-http.ts';

let h: DbHandle;
let auth: GameAuth;
let server: Server;
let base = '';
const mail: { to: string; otp: string }[] = [];
const sender: EmailSender = (to, otp) => {
  mail.push({ to, otp });
  return Promise.resolve();
};

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: h.db,
    webOrigin: null,
    rateLimit: false,
    emailSender: sender,
  });
  server = createServer((req, res) => {
    void handleAccountDeleteCancel(auth, req, res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await h.close();
});

const call = (method: string, path: string, body: unknown, token?: string): Promise<Response> =>
  auth.handler(
    new Request(`http://localhost/api/auth${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );

async function guest(): Promise<{ id: string; token: string }> {
  const body = (await (await call('POST', '/sign-in/anonymous', {})).json()) as {
    token: string;
    user: { id: string };
  };
  return { id: body.user.id, token: body.token };
}

describe('sign-in to an account waiting for its deletion (#109 decision 5)', () => {
  it('no merge; the account session carries deletionAt; cancel works from it', async () => {
    const email = `${randomUUID()}@mail.test`;
    const owner = await guest();
    const deletionAt = new Date(Date.now() + 3 * 86_400_000);
    await h.db
      .update(users)
      .set({ email, emailVerified: true, isAnonymous: false, deletionAt })
      .where(eq(users.id, owner.id));
    const g = await guest();
    mail.length = 0;
    await call('POST', '/email-otp/send-verification-otp', { email, type: 'sign-in' }, g.token);
    const otp = mail.find((m) => m.to === email)?.otp;
    const res = await call('POST', '/sign-in/email-otp', { email, otp }, g.token);
    expect(res.status).toBe(200);
    const signed = (await res.json()) as {
      token: string;
      user: { id: string; deletionAt: string };
    };
    expect(signed.user.id).toBe(owner.id);
    expect(new Date(signed.user.deletionAt).getTime()).toBe(deletionAt.getTime());
    // The guest of this device stays as it was: an account waiting for its deletion takes no guest.
    const [guestRow] = await h.db.select().from(users).where(eq(users.id, g.id));
    expect(guestRow?.isAnonymous).toBe(true);

    const token = res.headers.get('set-auth-token') ?? signed.token;
    const session = (await (await call('GET', '/get-session', undefined, token)).json()) as {
      user: { id: string; deletionAt: string | null };
    };
    expect(session.user.id).toBe(owner.id);
    expect(session.user.deletionAt).toBe(signed.user.deletionAt);

    const cancel = await fetch(`${base}/api/account/delete/cancel`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(cancel.status).toBe(200);
    const [after] = await h.db.select().from(users).where(eq(users.id, owner.id));
    expect(after?.deletionAt).toBeNull();
  });
});
