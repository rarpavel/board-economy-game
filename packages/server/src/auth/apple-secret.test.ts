/** #109: Sign in with Apple's client secret is signed at boot from the team's key (Apple caps a secret at 6 months). */
import { generateKeyPairSync, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createAuth } from './auth.ts';
import { APPLE_SECRET_TTL_SEC, appleClientSecret, socialLoginsFromEnv } from './logins.ts';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

const part = (jwt: string, i: number): Record<string, unknown> =>
  JSON.parse(Buffer.from(jwt.split('.')[i] ?? '', 'base64url').toString()) as Record<
    string,
    unknown
  >;

describe('Apple client secret', () => {
  it('ES256 JWT: kid, team as issuer, Services ID as subject, Apple as audience, 180 days, valid signature', () => {
    const jwt = appleClientSecret(
      { teamId: 'TEAM123', keyId: 'KEY456', clientId: 'com.rollisle.web', privateKey: PEM },
      1_000,
    );
    expect(part(jwt, 0)).toEqual({ alg: 'ES256', kid: 'KEY456' });
    expect(part(jwt, 1)).toEqual({
      iss: 'TEAM123',
      iat: 1_000,
      exp: 1_000 + APPLE_SECRET_TTL_SEC,
      aud: 'https://appleid.apple.com',
      sub: 'com.rollisle.web',
    });
    expect(APPLE_SECRET_TTL_SEC).toBeLessThan(183 * 24 * 60 * 60);
    const [h, c, s] = jwt.split('.');
    expect(
      verify(
        'sha256',
        Buffer.from(`${h}.${c}`),
        {
          key: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
          dsaEncoding: 'ieee-p1363',
        },
        Buffer.from(s ?? '', 'base64url'),
      ),
    ).toBe(true);
  });

  it('from env: the key (with \\n escapes) wins over a ready secret; without either Apple is off', () => {
    const env = {
      APPLE_CLIENT_ID: 'com.rollisle.web',
      APPLE_TEAM_ID: 'TEAM123',
      APPLE_KEY_ID: 'KEY456',
      APPLE_PRIVATE_KEY: PEM.replace(/\n/g, '\\n'),
      APPLE_CLIENT_SECRET: 'old',
    };
    const apple = socialLoginsFromEnv(env).apple;
    expect(apple?.clientSecret?.split('.')).toHaveLength(3);
    expect(apple?.disableSignUp).toBe(true);
    expect(socialLoginsFromEnv({ APPLE_CLIENT_ID: 'x', APPLE_TEAM_ID: 't' }).apple).toBeUndefined();
    expect(
      socialLoginsFromEnv({ APPLE_CLIENT_ID: 'x', APPLE_CLIENT_SECRET: 'jwt' }).apple?.clientSecret,
    ).toBe('jwt');
  });

  it('Apple on: its form-post origin is trusted by Better Auth', () => {
    const auth = createAuth({
      secret: 'test-secret-0123456789-abcdefghijklmnop',
      db: null,
      webOrigin: 'https://play.rollisle.test',
      socialLogins: socialLoginsFromEnv({ APPLE_CLIENT_ID: 'x', APPLE_CLIENT_SECRET: 'jwt' }),
    });
    expect(auth.options.trustedOrigins).toEqual([
      'https://play.rollisle.test',
      'https://appleid.apple.com',
    ]);
  });
});
