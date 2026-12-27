/**
 * The auth secrets from the environment (docs/ops/secrets.md). Kept out of main.ts so that the rotation wiring has a
 * test (tech-lead re-audit r2 M4): after a rotation the tokens of the previous secret still sign in, and the derived
 * keys keep their seed, KEYS_SECRET, so device hashes, goals and web push stay as they were.
 */
type Env = Readonly<Record<string, string | undefined>>;

export interface AuthSecrets {
  /** Signs sessions and guests. */
  readonly secret: string;
  /** The secret before a rotation, still accepted for sign-in. */
  readonly previousSecret: string | null;
  /** Seed of the derived keys (device hashes, goals, web push, aliases). */
  readonly keysSecret: string;
  /** True when no BETTER_AUTH_SECRET was set and `fresh` made one for this process. */
  readonly generated: boolean;
}

const val = (env: Env, k: string): string | null => {
  const v = env[k];
  return v === undefined || v === '' ? null : v;
};

/**
 * Throws without BETTER_AUTH_SECRET when there is a database: stored guests need a stable secret. Without a database
 * guests die with the process, so `fresh()` is enough.
 */
export function authSecretsFromEnv(
  env: Env,
  hasDatabase: boolean,
  fresh: () => string,
): AuthSecrets {
  const set = val(env, 'BETTER_AUTH_SECRET');
  if (set === null && hasDatabase) throw new Error('BETTER_AUTH_SECRET is not set');
  const secret = set ?? fresh();
  return {
    secret,
    previousSecret: val(env, 'BETTER_AUTH_SECRET_PREVIOUS'),
    keysSecret: val(env, 'KEYS_SECRET') ?? secret,
    generated: set === null,
  };
}
