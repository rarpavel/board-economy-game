import { describe, expect, it } from 'vitest';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { anonymous, bearer } from 'better-auth/plugins';
import { previousSecret, signToken } from './previous-secret.ts';

const OLD = 'old-secret-0123456789-abcdefghijklmnopqrstuv';
const NEW = 'new-secret-0123456789-abcdefghijklmnopqrstuv';
const OTHER = 'other-secret-0123456789-abcdefghijklmnopqrs';

// One store for both instances: the same machine before and after the rotation.
const store = { user: [], session: [], account: [], verification: [] };
const make = (secret: string, previous?: string) =>
  betterAuth({
    secret,
    baseURL: 'http://localhost:3000',
    database: memoryAdapter(store),
    plugins: [anonymous(), ...(previous === undefined ? [] : [previousSecret(previous)]), bearer()],
  });

async function signIn(auth: ReturnType<typeof make>): Promise<string> {
  const res = await auth.handler(
    new Request('http://localhost:3000/api/auth/sign-in/anonymous', { method: 'POST' }),
  );
  expect(res.status).toBe(200);
  const token = res.headers.get('set-auth-token');
  expect(token).toBeTruthy();
  return token as string;
}

const userOf = async (auth: ReturnType<typeof make>, token: string) =>
  (await auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${token}` }) }))?.user
    .id ?? null;

describe('previous session secret', () => {
  it('a token of the old secret signs in after the rotation, a forged one does not', async () => {
    const before = make(OLD);
    const token = await signIn(before);
    const id = await userOf(before, token);
    expect(id).not.toBeNull();

    expect(await userOf(make(NEW), token)).toBeNull();
    const rotated = make(NEW, OLD);
    expect(await userOf(rotated, token)).toBe(id);
    expect(await userOf(rotated, encodeURIComponent(token))).toBe(id);
    // New sign-ins use the new secret and still work.
    const fresh = await signIn(rotated);
    expect(await userOf(rotated, fresh)).not.toBeNull();
    // A signature of neither secret stays out.
    const value = token.slice(0, token.lastIndexOf('.'));
    expect(await userOf(rotated, `${value}.${signToken(OTHER, value)}`)).toBeNull();
    expect(await userOf(rotated, `${value}.`)).toBeNull();
  });

  it('signs like Better Auth', async () => {
    const auth = make(NEW);
    const token = await signIn(auth);
    const dot = token.lastIndexOf('.');
    expect(signToken(NEW, decodeURIComponent(token.slice(0, dot)))).toBe(
      decodeURIComponent(token.slice(dot + 1)),
    );
  });
});
