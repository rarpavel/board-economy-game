/**
 * The production email sender for sign-in codes (#109 decision 2, #209): Postmark's or Resend's HTTP API, called with
 * `fetch` (no SDK, AGENTS.md dependencies). Configured only from env: EMAIL_PROVIDER=postmark with
 * EMAIL_POSTMARK_TOKEN (the server API token, a secret), or EMAIL_PROVIDER=resend with EMAIL_RESEND_KEY (a sending
 * API key, a secret); EMAIL_FROM (a confirmed sender or domain, `Rollisle <code@…>`). None set = no sender (email
 * sign-in hidden, as before); a partial set fails the boot so a typo never ships silently.
 *
 * The letter is in both languages, Ukrainian first (the sender is called without the player's locale); the copy is
 * texts-v1 §4.60 `email.code.*`.
 */
import type { EmailSender } from './logins.ts';

type Env = Readonly<Record<string, string | undefined>>;
type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

export const POSTMARK_URL = 'https://api.postmarkapp.com/email';
export const RESEND_URL = 'https://api.resend.com/emails';
/** A code request must not hang the sign-in route; both providers answer in well under a second. */
export const EMAIL_TIMEOUT_MS = 10_000;

/** texts-v1 §4.60 (`email.code.subject`, `email.code.body`); `{code}`, `{minutes}` filled in here. */
export const EMAIL_CODE_TEXTS = {
  subject: 'Rollisle: {code}',
  uk: 'Твій код для входу в Rollisle: {code}. Він діє {minutes} хв. Якщо це не ти, просто проігноруй цей лист.',
  en: 'Your Rollisle sign-in code: {code}. It works for {minutes} min. If this wasn’t you, just ignore this email.',
} as const;

export interface EmailCodeLetter {
  readonly subject: string;
  readonly text: string;
}

export function emailCodeLetter(otp: string, minutes: number): EmailCodeLetter {
  const fill = (s: string): string =>
    s.replaceAll('{code}', otp).replaceAll('{minutes}', String(minutes));
  return {
    subject: fill(EMAIL_CODE_TEXTS.subject),
    text: `${fill(EMAIL_CODE_TEXTS.uk)}\n\n${fill(EMAIL_CODE_TEXTS.en)}\n`,
  };
}

export interface PostmarkOptions {
  readonly token: string;
  readonly from: string;
  readonly minutes: number;
  readonly fetchFn?: FetchFn;
  readonly timeoutMs?: number;
}

/**
 * Sends one plain-text letter per code; throws on any non-2xx answer, a timeout or a network error. Better Auth 1.7
 * runs the sender through `runInBackgroundOrAwait`, which logs and swallows that error, so the code route still
 * answers «sent»: the failure is visible only in the server log (status and ErrorCode, never the address or code).
 */
export function postmarkEmailSender(o: PostmarkOptions): EmailSender {
  const fetchFn: FetchFn = o.fetchFn ?? ((url, init) => fetch(url, init));
  return async (to, otp, kind) => {
    const letter = emailCodeLetter(otp, o.minutes);
    const res = await fetchFn(POSTMARK_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Postmark-Server-Token': o.token,
      },
      body: JSON.stringify({
        From: o.from,
        To: to,
        Subject: letter.subject,
        TextBody: letter.text,
        MessageStream: 'outbound',
        Tag: `code-${kind}`,
        TrackOpens: false,
        TrackLinks: 'None',
      }),
      signal: AbortSignal.timeout(o.timeoutMs ?? EMAIL_TIMEOUT_MS),
    });
    if (!res.ok) {
      // Only Postmark's numeric ErrorCode: its Message can quote the recipient's address, which stays out of logs.
      const body = (await res.json().catch(() => null)) as { ErrorCode?: unknown } | null;
      const code = typeof body?.ErrorCode === 'number' ? body.ErrorCode : 'unknown';
      const error = new Error(`postmark answered ${res.status}, ErrorCode ${code}`);
      console.error('email code not sent:', error.message);
      throw error;
    }
  };
}

export interface ResendOptions {
  readonly key: string;
  readonly from: string;
  readonly minutes: number;
  readonly fetchFn?: FetchFn;
  readonly timeoutMs?: number;
}

/** Resend's counterpart of `postmarkEmailSender`: the same letter, the same error contract. */
export function resendEmailSender(o: ResendOptions): EmailSender {
  const fetchFn: FetchFn = o.fetchFn ?? ((url, init) => fetch(url, init));
  return async (to, otp, kind) => {
    const letter = emailCodeLetter(otp, o.minutes);
    const res = await fetchFn(RESEND_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${o.key}`,
      },
      body: JSON.stringify({
        from: o.from,
        to,
        subject: letter.subject,
        text: letter.text,
        tags: [{ name: 'kind', value: `code-${kind}` }],
      }),
      signal: AbortSignal.timeout(o.timeoutMs ?? EMAIL_TIMEOUT_MS),
    });
    if (!res.ok) {
      // Only Resend's error name (e.g. validation_error): its message can quote the recipient's address.
      const body = (await res.json().catch(() => null)) as { name?: unknown } | null;
      const name =
        typeof body?.name === 'string' && /^[a-z_]{1,64}$/.test(body.name) ? body.name : 'unknown';
      const error = new Error(`resend answered ${res.status}, ${name}`);
      console.error('email code not sent:', error.message);
      throw error;
    }
  };
}

const val = (env: Env, k: string): string | null => {
  const v = env[k]?.trim();
  return v === undefined || v === '' ? null : v;
};

/** The configured sender, or null when no EMAIL_* is set. Throws on an incomplete or unknown configuration. */
export function emailSenderFromEnv(
  env: Env,
  minutes: number,
  fetchFn?: FetchFn,
): EmailSender | null {
  const provider = val(env, 'EMAIL_PROVIDER');
  const token = val(env, 'EMAIL_POSTMARK_TOKEN');
  const key = val(env, 'EMAIL_RESEND_KEY');
  const from = val(env, 'EMAIL_FROM');
  if (provider === null && token === null && key === null && from === null) return null;
  const fetchOpt = fetchFn === undefined ? {} : { fetchFn };
  if (provider === 'postmark') {
    if (token === null || from === null)
      throw new Error('EMAIL_PROVIDER=postmark needs EMAIL_POSTMARK_TOKEN and EMAIL_FROM');
    return postmarkEmailSender({ token, from, minutes, ...fetchOpt });
  }
  if (provider === 'resend') {
    if (key === null || from === null)
      throw new Error('EMAIL_PROVIDER=resend needs EMAIL_RESEND_KEY and EMAIL_FROM');
    return resendEmailSender({ key, from, minutes, ...fetchOpt });
  }
  throw new Error(`EMAIL_PROVIDER must be "postmark" or "resend" (got ${provider ?? 'nothing'})`);
}

/**
 * The provider failed on its side (5xx, 429 rate or daily limit, 401/403 key) or could not be reached: the player is
 * told the code went out (Better Auth does not leak whether an address exists), so nobody would notice email login
 * is down. `report` sends the `email.failed` ops alert. A refused address (400/422) is the player's typo, not an outage.
 */
export function withOutageReport(sender: EmailSender, report: () => void): EmailSender {
  return async (to, otp, kind) => {
    try {
      await sender(to, otp, kind);
    } catch (e) {
      const status = /answered (\d{3})/.exec((e as Error).message)?.[1];
      if (status === undefined || /^(5\d\d|429|401|403)$/.test(status)) report();
      throw e;
    }
  };
}
