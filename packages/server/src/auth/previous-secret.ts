/**
 * Rotation of the session secret without signing anybody out (docs/ops/secrets.md): a bearer token signed with the
 * previous secret (`BETTER_AUTH_SECRET_PREVIOUS`) is accepted as if signed with the current one. Better Auth's own
 * `secrets` option covers what it encrypts, not the HMAC of a session token, and a guest has no other way back in.
 * Only the signature changes: the session row, its expiry and revocation work as before.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createAuthMiddleware } from 'better-auth/api';
import type { BetterAuthPlugin } from 'better-auth';

/** HMAC-SHA256 in base64: the signature of Better Auth's signed session cookie, which a bearer token carries. */
export function signToken(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value).digest('base64');
}

/** The signature matches, written as base64 or base64url (Better Auth's bearer check accepts both). */
function signedBy(secret: string, value: string, signature: string): boolean {
  const want = createHmac('sha256', secret).update(value).digest();
  const got = Buffer.from(signature.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  return got.length === want.length && timingSafeEqual(got, want);
}

const BEARER = 'bearer ';

export function previousSecret(previous: string): BetterAuthPlugin {
  return {
    id: 'rollisle-previous-secret',
    hooks: {
      before: [
        {
          matcher: (ctx) =>
            Boolean(ctx.request?.headers.get('authorization') ?? ctx.headers?.get('authorization')),
          handler: createAuthMiddleware(async (ctx) => {
            const header =
              ctx.request?.headers.get('authorization') ?? ctx.headers?.get('authorization') ?? '';
            if (header.slice(0, BEARER.length).toLowerCase() !== BEARER) return;
            let token = header.slice(BEARER.length).trim();
            if (token.includes('%')) {
              try {
                token = decodeURIComponent(token);
              } catch {
                return;
              }
            }
            const dot = token.lastIndexOf('.');
            if (dot <= 0) return;
            const value = token.slice(0, dot);
            const signature = token.slice(dot + 1);
            const current = ctx.context.secret;
            // Signed with the current secret: the bearer plugin takes it as always.
            if (signedBy(current, value, signature)) return;
            if (!signedBy(previous, value, signature)) return;
            const headers = new Headers(ctx.request?.headers ?? ctx.headers ?? undefined);
            const name = ctx.context.authCookies.sessionToken.name;
            const cookie = `${name}=${value}.${signToken(current, value)}`;
            const existing = headers.get('cookie');
            headers.set('cookie', existing ? `${existing}; ${cookie}` : cookie);
            return { context: { headers } };
          }),
        },
      ],
    },
  };
}
