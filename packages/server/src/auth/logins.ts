/**
 * Login methods a guest can link (#109 decision 1, spec §12 «Способи прив'язки», D88): Google, Apple, Discord and a
 * 6-digit email code. A provider exists only when its keys are in the environment (Pasha's accounts, #209), so a
 * build without them shows no button for it; the email code needs a sender. Sign-up through any of them is off: a
 * login is created only by linking it to a signed-in guest (same user id), and signing in with a login reaches an
 * existing account only.
 */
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

/**
 * The providers whose keys are set: GOOGLE_CLIENT_ID/SECRET, APPLE_CLIENT_ID/SECRET (the signed client-secret JWT)
 * with optional APPLE_APP_BUNDLE_ID, DISCORD_CLIENT_ID/SECRET. Sign-up stays off for every one.
 */
export function socialLoginsFromEnv(env: Env): SocialLogins {
  const pair = (prefix: string): { clientId: string; clientSecret: string } | null => {
    const clientId = val(env, `${prefix}_CLIENT_ID`);
    const clientSecret = val(env, `${prefix}_CLIENT_SECRET`);
    return clientId === null || clientSecret === null ? null : { clientId, clientSecret };
  };
  const google = pair('GOOGLE');
  const apple = pair('APPLE');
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
export function devEmailSender(log: (line: string) => void = console.log): EmailSender {
  return (to, otp, kind) => {
    log(`email code for ${to} (${kind}): ${otp}`);
    return Promise.resolve();
  };
}
