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
 *   `{ email, type: 'sign-in' }`, then the same sign-in, which takes in the guest the age step just made.
 * The client never decides who owns what; it only keeps the token the server hands back.
 */
import { tokenOf } from './guest.ts';
import type { TokenStore } from './token-store.ts';

export type LinkStart = 'sent' | 'unavailable' | 'notGuest' | 'rateLimited' | 'failed';
export type LinkVerify =
  'linked' | 'accountExists' | 'invalidOtp' | 'taken' | 'rateLimited' | 'failed';
export type MergeResult = 'merged' | 'invalidOtp' | 'inMatch' | 'rateLimited' | 'failed';

/** What the browser autocompletes and the server accepts (z.email().max(254)); the server has the last word. */
export function plausibleEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export const OTP_PATTERN = /^\d{6}$/;

export class AccountApi {
  private readonly endpoint: string;
  private readonly tokens: TokenStore;
  private readonly fetchFn: typeof fetch;

  constructor(endpoint: string, tokens: TokenStore, fetchFn: typeof fetch = fetch) {
    this.endpoint = endpoint;
    this.tokens = tokens;
    this.fetchFn = fetchFn;
  }

  private async call(path: string, method: string, body?: unknown): Promise<Response | null> {
    const fetchFn = this.fetchFn;
    const token = await this.tokens.get();
    const headers: Record<string, string> = {};
    if (token !== null) headers['Authorization'] = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    try {
      return await fetchFn(`${this.endpoint}${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      return null;
    }
  }

  /** True for a guest, false for an account, null when unknown (no session, no connection). */
  async isGuest(): Promise<boolean | null> {
    if ((await this.tokens.get()) === null) return null;
    const res = await this.call('/api/auth/get-session', 'GET');
    if (res === null || !res.ok) return null;
    const b = (await res.json().catch(() => null)) as { user?: { isAnonymous?: unknown } } | null;
    const anon = b?.user?.isAnonymous;
    return anon === true ? true : anon === false || anon === null ? false : null;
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
