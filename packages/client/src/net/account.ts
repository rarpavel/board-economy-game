/**
 * Linking a login to the guest (issue 109 decision 2, UX v2 §4.3 «Прив'язка входу», §5 step 2). Email codes only for now;
 * Google, Apple and Discord come once their keys exist (issue 209) and the server lists them.
 * - `GET /api/auth/get-session` → `{ user: { isAnonymous } }`: guest or account.
 * - `POST /api/account/link-email` `{ email }` → `{ sent: true }`; 404 = no email sender on this server, 409 = not a
 *   guest, 429 = too many codes.
 * - `POST /api/account/link-email/verify` `{ email, otp }` → `{ result: 'linked' | 'accountExists' }`; 400
 *   `invalidOtp`, 409 `taken` (start again).
 * - `accountExists` → «Продовжити» signs in with `POST /api/auth/sign-in/email-otp` `{ email, otp }` while the guest's
 *   token is still sent: the server merges the guest into the account (D165) and answers the account's token.
 * - A fresh device («Вже маєш акаунт? Увійти»): `POST /api/auth/email-otp/send-verification-otp`
 *   `{ email, type: 'sign-in' }`, then the same sign-in. No session is needed (З1030); a guest there is taken in.
 * The client never decides who owns what; it only keeps the token the server hands back.
 */
import { tokenOf } from './guest.ts';
import type { TokenStore } from './token-store.ts';

export type LinkStart = 'sent' | 'unavailable' | 'notGuest' | 'rateLimited' | 'failed';
export type LinkVerify =
  'linked' | 'accountExists' | 'invalidOtp' | 'taken' | 'rateLimited' | 'failed';
export type MergeResult = 'merged' | 'invalidOtp' | 'inMatch' | 'rateLimited' | 'failed';

export type AgeCode =
  { readonly code: string; readonly until: Date } | { readonly refused: 'rateLimited' | 'failed' };

/** What the browser autocompletes and the server accepts (z.email().max(254)); the server has the last word. */
export function plausibleEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export const OTP_PATTERN = /^\d{6}$/;

/** Google, Apple, Discord (server `accounts/social.ts`). */
export type SocialProvider = 'google' | 'apple' | 'discord';
export type SocialIntent = 'link' | 'signIn';
/** Where the provider flow ended (the server's `#social=` result). */
export const SOCIAL_RESULTS = [
  'linked',
  'signedIn',
  'exists',
  'otherAccount',
  'noAccount',
  'inMatch',
  'cancelled',
  'failed',
] as const;
export type SocialResult = (typeof SOCIAL_RESULTS)[number];
export type SocialStart =
  { readonly ticket: string } | { readonly refused: 'inMatch' | 'unavailable' | 'failed' };

/** `POST /api/account/delete`: a guest goes at once; an account gets 7 days to cancel (UX v2 §4.3, spec §16а). */
export type DeleteResult =
  | { readonly deleted: 'now' }
  | { readonly deleted: 'scheduled'; readonly at: Date }
  /** An account's session is older than 10 minutes: sign in again with a code, then repeat. */
  | { readonly refused: 'reauth' | 'inMatch' | 'failed' };

export class AccountApi {
  private readonly endpoint: string;
  private readonly tokens: TokenStore;
  private readonly fetchFn: typeof fetch;

  constructor(endpoint: string, tokens: TokenStore, fetchFn: typeof fetch = fetch) {
    this.endpoint = endpoint;
    this.tokens = tokens;
    this.fetchFn = fetchFn;
  }

  private async call(
    path: string,
    method: string,
    body?: unknown,
    init: Pick<RequestInit, 'credentials'> = {},
  ): Promise<Response | null> {
    const fetchFn = this.fetchFn;
    const token = await this.tokens.get();
    const headers: Record<string, string> = {};
    if (token !== null) headers['Authorization'] = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    try {
      return await fetchFn(`${this.endpoint}${path}`, {
        ...init,
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      return null;
    }
  }

  /** Scenario audit r2 group 6 L1: the account's email from the last `session()` answer (null: a guest or none). */
  email: string | null = null;

  /** True for a guest, false for an account, null when unknown (no session, no connection). */
  async isGuest(): Promise<boolean | null> {
    return (await this.session())?.guest ?? null;
  }

  /**
   * The session's player: guest or account, the day an account is due to be deleted (null = not deleting) and the nick
   * (null when the server sent none).
   */
  async session(): Promise<{
    guest: boolean;
    deletionAt: Date | null;
    nick: string | null;
    /** Matches the server counted as finished (D132: 0 = a newcomer); null when it sent none. */
    finishedMatches: number | null;
    /** Scenario audit r2 group 6 L1: an account's own email (null for a guest or when none came). */
    email: string | null;
  } | null> {
    if ((await this.tokens.get()) === null) return null;
    const res = await this.call('/api/auth/get-session', 'GET');
    if (res === null || !res.ok) return null;
    const b = (await res.json().catch(() => null)) as {
      user?: {
        isAnonymous?: unknown;
        deletionAt?: unknown;
        nick?: unknown;
        finishedMatches?: unknown;
        email?: unknown;
      };
    } | null;
    const anon = b?.user?.isAnonymous;
    if (anon !== true && anon !== false && anon !== null) return null;
    const raw = b?.user?.deletionAt;
    const at = typeof raw === 'string' ? new Date(raw) : null;
    const nick = b?.user?.nick;
    const finished = b?.user?.finishedMatches;
    const rawEmail = b?.user?.email;
    // A guest's address is a placeholder under the reserved `.invalid` TLD (Better Auth anonymous), and an ex-guest who
    // linked only a social login keeps it: never shown as «Пошта».
    const email =
      anon !== true &&
      typeof rawEmail === 'string' &&
      plausibleEmail(rawEmail) &&
      !rawEmail.toLowerCase().endsWith('.invalid')
        ? rawEmail
        : null;
    this.email = email;
    return {
      guest: anon === true,
      deletionAt: at !== null && !Number.isNaN(at.getTime()) ? at : null,
      nick: typeof nick === 'string' && nick.length > 0 && nick.length <= 64 ? nick : null,
      finishedMatches:
        Number.isSafeInteger(finished) && (finished as number) >= 0 ? (finished as number) : null,
      email,
    };
  }

  /**
   * «Завантажити мої дані» (safety audit r2 H1, D338): the player's copy as a JSON file; null when it failed, or when
   * too many copies were asked for this hour.
   */
  async exportData(): Promise<Blob | null> {
    const res = await this.call('/api/account/export', 'GET');
    if (res === null || !res.ok) return null;
    return res.blob().catch(() => null);
  }

  /** «Вказано не той вік» (D1080): a one-use code for the letter to support; it tells nothing about the stored age. */
  async ageCode(): Promise<AgeCode> {
    const res = await this.call('/api/account/age-code', 'POST');
    if (res === null) return { refused: 'failed' };
    if (res.status === 429) return { refused: 'rateLimited' };
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const code = body?.['code'];
    const until = new Date(String(body?.['expiresAt']));
    return res.ok && typeof code === 'string' && !Number.isNaN(until.getTime())
      ? { code, until }
      : { refused: 'failed' };
  }

  /** «Скасувати видалення» within the 7 days. */
  async cancelDeletion(): Promise<boolean> {
    const res = await this.call('/api/account/delete/cancel', 'POST');
    return res !== null && res.ok;
  }

  async linkEmail(email: string): Promise<LinkStart> {
    const res = await this.call('/api/account/link-email', 'POST', { email });
    if (res === null) return 'failed';
    if (res.ok) return 'sent';
    if (res.status === 404) return 'unavailable';
    if (res.status === 409) return 'notGuest';
    if (res.status === 429) return 'rateLimited';
    return 'failed';
  }

  /** A sign-in code for an existing account; the server answers alike whether or not the address has one. */
  async sendSignInCode(email: string): Promise<LinkStart> {
    const res = await this.call('/api/auth/email-otp/send-verification-otp', 'POST', {
      email,
      type: 'sign-in',
    });
    if (res === null) return 'failed';
    if (res.ok) return 'sent';
    if (res.status === 404) return 'unavailable';
    if (res.status === 429) return 'rateLimited';
    return 'failed';
  }

  async verify(email: string, otp: string): Promise<LinkVerify> {
    const res = await this.call('/api/account/link-email/verify', 'POST', { email, otp });
    if (res === null) return 'failed';
    const b = (await res.json().catch(() => null)) as { result?: unknown; error?: unknown } | null;
    if (res.ok) {
      return b?.result === 'linked' || b?.result === 'accountExists' ? b.result : 'failed';
    }
    if (res.status === 400 && b?.error === 'invalidOtp') return 'invalidOtp';
    if (res.status === 409 && b?.error === 'taken') return 'taken';
    if (res.status === 429) return 'rateLimited';
    return 'failed';
  }

  /** «Видалити назавжди». */
  async deleteAccount(): Promise<DeleteResult> {
    const res = await this.call('/api/account/delete', 'POST');
    if (res === null) return { refused: 'failed' };
    const b = (await res.json().catch(() => null)) as {
      deleted?: unknown;
      deletionAt?: unknown;
      error?: unknown;
    } | null;
    if (res.ok && b?.deleted === 'now') return { deleted: 'now' };
    if (res.ok && b?.deleted === 'scheduled' && typeof b.deletionAt === 'string') {
      const at = new Date(b.deletionAt);
      if (!Number.isNaN(at.getTime())) return { deleted: 'scheduled', at };
    }
    if (res.status === 403 && b?.error === 'reauth') return { refused: 'reauth' };
    if (res.status === 409) return { refused: 'inMatch' };
    return { refused: 'failed' };
  }

  /** «Вийти» (accounts only): the server drops the session; the caller forgets the token either way. */
  async signOut(): Promise<void> {
    await this.call('/api/auth/sign-out', 'POST');
  }

  /** A one-use ticket for `POST /api/account/social/go` (the server checks session, provider and seat). */
  async startSocial(
    provider: SocialProvider,
    intent: SocialIntent,
    popup: boolean,
  ): Promise<SocialStart> {
    const res = await this.call('/api/account/social/start', 'POST', { provider, intent, popup });
    if (res === null) return { refused: 'failed' };
    if (res.status === 409) return { refused: 'inMatch' };
    if (res.status === 404) return { refused: 'unavailable' };
    const b = (await res.json().catch(() => null)) as { ticket?: unknown } | null;
    if (res.ok && typeof b?.ticket === 'string') return { ticket: b.ticket };
    return { refused: 'failed' };
  }

  /**
   * The token of a provider sign-in, by its one-use code; kept as this device's session. The server gives it only with
   * the cookie of the flow (З1130), sent also when the page and the server have different addresses (`pnpm dev`).
   */
  async claimSocial(code: string): Promise<boolean> {
    const res = await this.call(
      '/api/account/social/claim',
      'POST',
      { code },
      { credentials: 'include' },
    );
    if (res === null || !res.ok) return false;
    const token = tokenOf(await res.json().catch(() => null));
    if (token === null) return false;
    await this.tokens.set(token);
    return true;
  }

  /** Google's own page for the system browser, in an app shell (server `accounts/social-app.ts`). */
  async startAppSocial(
    provider: SocialProvider,
    intent: SocialIntent,
  ): Promise<
    | { readonly url: string; readonly key: string | null }
    | { readonly refused: 'inMatch' | 'failed' }
  > {
    const res = await this.call('/api/account/social/app/start', 'POST', { provider, intent });
    if (res?.status === 409) return { refused: 'inMatch' };
    if (res === null || !res.ok) return { refused: 'failed' };
    const b = (await res.json().catch(() => null)) as { url?: unknown; key?: unknown } | null;
    return typeof b?.url === 'string' && b.url.startsWith('https://')
      ? { url: b.url, key: typeof b.key === 'string' ? b.key : null }
      : { refused: 'failed' };
  }

  /**
   * The end of that flow by its one-use code; the token of a sign-in is kept as this device's session. `key`: what the
   * start gave a device that had no session (З1030).
   */
  async claimAppSocial(code: string, key: string | null = null): Promise<SocialResult> {
    const res = await this.call(
      '/api/account/social/app/claim',
      'POST',
      key === null ? { code } : { code, key },
    );
    if (res === null || !res.ok) return 'failed';
    const b = (await res.json().catch(() => null)) as { result?: unknown } | null;
    const result = SOCIAL_RESULTS.find((r) => r === b?.result) ?? 'failed';
    if (result !== 'signedIn') return result;
    const token = tokenOf(b);
    if (token === null) return 'failed';
    await this.tokens.set(token);
    return 'signedIn';
  }

  /** The providers linked to this player (`GET /api/auth/list-accounts`); null when unknown. */
  async linkedProviders(): Promise<ReadonlySet<string> | null> {
    const res = await this.call('/api/auth/list-accounts', 'GET');
    if (res === null || !res.ok) return null;
    const b = (await res.json().catch(() => null)) as unknown;
    if (!Array.isArray(b)) return null;
    const ids = b.flatMap((a: unknown) =>
      typeof a === 'object' &&
      a !== null &&
      typeof (a as { providerId?: unknown }).providerId === 'string'
        ? [(a as { providerId: string }).providerId]
        : [],
    );
    return new Set(ids);
  }

  /** «Продовжити» on «Цей вхід уже має акаунт»: the guest's progress goes into the account, whose token we keep. */
  async mergeInto(email: string, otp: string): Promise<MergeResult> {
    const res = await this.call('/api/auth/sign-in/email-otp', 'POST', { email, otp });
    if (res === null) return 'failed';
    if (res.status === 429) return 'rateLimited';
    if (res.status === 409) return 'inMatch';
    if (res.status === 400 || res.status === 401 || res.status === 403) return 'invalidOtp';
    if (!res.ok) return 'failed';
    const token = tokenOf(await res.json().catch(() => null));
    if (token === null) return 'failed';
    await this.tokens.set(token);
    return 'merged';
  }
}
