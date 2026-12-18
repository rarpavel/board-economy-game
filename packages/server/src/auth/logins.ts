/**
 * Login methods a guest can link (#109 decision 1, spec §12 «Способи прив'язки», D88): Google, Apple, Discord and a
 * 6-digit email code. A provider exists only when its keys are in the environment (Pasha's accounts, #209), so a
 * build without them shows no button for it; the email code needs a sender. Sign-up through any of them is off: a
 * login is created only by linking it to a signed-in guest (same user id), and signing in with a login reaches an
 * existing account only.
 */
import { createPrivateKey, sign } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AppleOptions, DiscordOptions, GoogleOptions } from 'better-auth/social-providers';

export type LoginProvider = 'google' | 'apple' | 'discord';

export interface SocialLogins {
  readonly google?: GoogleOptions;
  readonly apple?: AppleOptions;
  readonly discord?: DiscordOptions;
}

/** What the email code is for, as Better Auth's email-OTP plugin names it. */
export type OtpKind = 'sign-in' | 'email-verification' | 'forget-password' | 'change-email';

/** Sends one email with the code (EMAIL_* in production, #209); throws when the mail could not be handed over. */
export type EmailSender = (to: string, otp: string, kind: OtpKind) => Promise<void>;

type Env = Readonly<Record<string, string | undefined>>;

const val = (env: Env, k: string): string | null => {
  const v = env[k]?.trim();
  return v === undefined || v === '' ? null : v;
};

/** Apple caps a client secret at 6 months; a fresh one is signed at every boot (deploys come far more often). */
export const APPLE_SECRET_TTL_SEC = 180 * 24 * 60 * 60;

const b64url = (b: Buffer | string): string => Buffer.from(b).toString('base64url');

/**
 * Sign in with Apple's client secret: an ES256 JWT signed with the «Sign in with Apple» key (.p8) of the team
 * (Apple, «Creating a client secret»). `privateKey` is the PEM, with real or `\n` line breaks.
 */
export function appleClientSecret(
  o: { teamId: string; keyId: string; clientId: string; privateKey: string },
  nowSec: number = Math.floor(Date.now() / 1000),
): string {
  const header = b64url(JSON.stringify({ alg: 'ES256', kid: o.keyId }));
  const claims = b64url(
    JSON.stringify({
      iss: o.teamId,
      iat: nowSec,
      exp: nowSec + APPLE_SECRET_TTL_SEC,
      aud: 'https://appleid.apple.com',
      sub: o.clientId,
    }),
  );
  const key = createPrivateKey(o.privateKey.replace(/\\n/g, '\n'));
  const sig = sign('sha256', Buffer.from(`${header}.${claims}`), {
    key,
    dsaEncoding: 'ieee-p1363',
  });
  return `${header}.${claims}.${b64url(sig)}`;
}

/**
 * The providers whose keys are set: GOOGLE_CLIENT_ID/SECRET, DISCORD_CLIENT_ID/SECRET, and Apple: APPLE_CLIENT_ID
 * (the Services ID) with either APPLE_TEAM_ID + APPLE_KEY_ID + APPLE_PRIVATE_KEY (the secret is signed here) or a
 * ready APPLE_CLIENT_SECRET JWT; optional APPLE_APP_BUNDLE_ID. Sign-up stays off for every one.
 */
export function socialLoginsFromEnv(env: Env): SocialLogins {
  const pair = (prefix: string): { clientId: string; clientSecret: string } | null => {
    const clientId = val(env, `${prefix}_CLIENT_ID`);
    const clientSecret = val(env, `${prefix}_CLIENT_SECRET`);
    return clientId === null || clientSecret === null ? null : { clientId, clientSecret };
  };
  const google = pair('GOOGLE');
  const appleId = val(env, 'APPLE_CLIENT_ID');
  const appleKey = {
    teamId: val(env, 'APPLE_TEAM_ID'),
    keyId: val(env, 'APPLE_KEY_ID'),
    privateKey: val(env, 'APPLE_PRIVATE_KEY'),
  };
  const apple =
    appleId !== null &&
    appleKey.teamId !== null &&
    appleKey.keyId !== null &&
    appleKey.privateKey !== null
      ? {
          clientId: appleId,
          clientSecret: appleClientSecret({
            teamId: appleKey.teamId,
            keyId: appleKey.keyId,
            privateKey: appleKey.privateKey,
            clientId: appleId,
          }),
        }
      : pair('APPLE');
  const discord = pair('DISCORD');
  const bundle = val(env, 'APPLE_APP_BUNDLE_ID');
  return {
    ...(google === null ? {} : { google: { ...google, disableSignUp: true } }),
    ...(apple === null
      ? {}
      : {
          apple: {
            ...apple,
            disableSignUp: true,
            ...(bundle === null ? {} : { appBundleIdentifier: bundle }),
          },
        }),
    ...(discord === null ? {} : { discord: { ...discord, disableSignUp: true } }),
  };
}

/** Outside production without a real sender the code goes to the server log (local play and e2e only). */
export function devEmailSender(
  log: (line: string) => void = console.log,
  codes: DevEmailCodes | null = null,
): EmailSender {
  return (to, otp, kind) => {
    codes?.record(to, otp);
    log(`email code for ${to} (${kind}): ${otp}`);
    return Promise.resolve();
  };
}

/** Sign-in methods the client may offer (`GET /api/config` → `logins`). */
export type Login = 'email' | 'google' | 'apple' | 'discord';

/** Email when a sender exists, a provider when its keys are set; in that order. */
export function loginsOf(emailSender: EmailSender | null, social: SocialLogins): Login[] {
  return [
    ...(emailSender === null ? [] : ['email' as const]),
    ...(social.google === undefined ? [] : ['google' as const]),
    ...(social.apple === undefined ? [] : ['apple' as const]),
    ...(social.discord === undefined ? [] : ['discord' as const]),
  ];
}

/**
 * e2e only: the last email code per address, read by `GET /dev/last-email-code?email=`. Exists only with
 * `DEV_EMAIL_CODES=1` outside production (`devEmailCodesFromEnv`); the route also checks NODE_ENV on every request.
 */
export class DevEmailCodes {
  private readonly codes = new Map<string, string>();

  record(to: string, otp: string): void {
    if (this.codes.size >= 1000) this.codes.clear();
    this.codes.set(to.toLowerCase(), otp);
  }

  last(email: string): string | null {
    return this.codes.get(email.toLowerCase()) ?? null;
  }
}

export function devEmailCodesFromEnv(env: Env): DevEmailCodes | null {
  if (env['DEV_EMAIL_CODES'] !== '1') return null;
  if (env['NODE_ENV'] === 'production')
    throw new Error('DEV_EMAIL_CODES=1 is not allowed with NODE_ENV=production');
  return new DevEmailCodes();
}

export const DEV_EMAIL_CODE_PATH = '/dev/last-email-code';

/** `GET /dev/last-email-code?email=` → `{ code }` (404 when off, in production, or no code). Never throws. */
export function handleDevEmailCode(
  codes: DevEmailCodes | null,
  nodeEnv: string | undefined,
  req: IncomingMessage,
  res: ServerResponse,
): void {
  const answer = (status: number, body?: unknown): void => {
    if (body === undefined) {
      res.writeHead(status);
      res.end();
      return;
    }
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (codes === null || nodeEnv === 'production') return answer(404);
  if (req.method !== 'GET') return answer(405);
  const email = new URL(req.url ?? '/', 'http://x').searchParams.get('email') ?? '';
  const code = codes.last(email);
  return code === null ? answer(404) : answer(200, { code });
}
