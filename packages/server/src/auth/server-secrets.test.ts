// Tech-lead re-audit r2 M4: the secrets and the login email sender main.ts builds from the environment.
import { describe, expect, it, vi } from 'vitest';
import { loginEmailFromEnv } from './login-email.ts';
import { DevEmailCodes } from './logins.ts';
import { authSecretsFromEnv } from './secrets.ts';

const fresh = (): string => 'fresh';

describe('authSecretsFromEnv', () => {
  it('reads the secret, the previous one and the keys seed', () => {
    expect(
      authSecretsFromEnv(
        { BETTER_AUTH_SECRET: 'new', BETTER_AUTH_SECRET_PREVIOUS: 'old', KEYS_SECRET: 'old' },
        true,
        fresh,
      ),
    ).toEqual({ secret: 'new', previousSecret: 'old', keysSecret: 'old', generated: false });
  });

  it('seeds the keys with the secret when there is no KEYS_SECRET', () => {
    expect(authSecretsFromEnv({ BETTER_AUTH_SECRET: 's', KEYS_SECRET: '' }, true, fresh)).toEqual({
      secret: 's',
      previousSecret: null,
      keysSecret: 's',
      generated: false,
    });
  });

  it('refuses to start without a secret when there is a database', () => {
    expect(() => authSecretsFromEnv({}, true, fresh)).toThrow('BETTER_AUTH_SECRET is not set');
  });

  it('makes one for this process without a database', () => {
    expect(authSecretsFromEnv({ BETTER_AUTH_SECRET: '' }, false, fresh)).toEqual({
      secret: 'fresh',
      previousSecret: null,
      keysSecret: 'fresh',
      generated: true,
    });
  });
});

describe('loginEmailFromEnv', () => {
  const postmark = {
    EMAIL_PROVIDER: 'postmark',
    EMAIL_POSTMARK_TOKEN: 't',
    EMAIL_FROM: 'Rollisle <code@example.com>',
  };

  it('reports an outage of the configured provider', async () => {
    const reportOutage = vi.fn();
    const fetchFn = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('down', { status: 503 }));
    try {
      const { sender, real } = loginEmailFromEnv(
        { ...postmark, NODE_ENV: 'production' },
        { minutes: 5, reportOutage, devCodes: null },
      );
      expect(real).toBe(true);
      await expect(sender?.('a@example.com', '123456', 'sign-in')).rejects.toThrow();
      expect(reportOutage).toHaveBeenCalledOnce();
    } finally {
      fetchFn.mockRestore();
    }
  });

  it('has no email login in production without EMAIL_*', () => {
    expect(
      loginEmailFromEnv(
        { NODE_ENV: 'production' },
        { minutes: 5, reportOutage: vi.fn(), devCodes: null },
      ),
    ).toEqual({ sender: null, real: false });
  });

  it('writes the code to the log elsewhere, and keeps it for e2e', async () => {
    const lines: string[] = [];
    const devCodes = new DevEmailCodes();
    const { sender, real } = loginEmailFromEnv(
      {},
      { minutes: 5, reportOutage: vi.fn(), devCodes, log: (l) => lines.push(l) },
    );
    expect(real).toBe(false);
    await sender?.('a@example.com', '654321', 'sign-in');
    expect(lines.join('\n')).toContain('654321');
    expect(devCodes.last('a@example.com')).toBe('654321');
  });
});
