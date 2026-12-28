/**
 * The player's policy flags (spec 121 decision 1, server `GET /api/me` → `{ policy }`): what differs for 13–17 (D191).
 * The client never learns an age or a date, only these flags.
 */
import type { TokenStore } from './token-store.ts';

export interface PlayerPolicy {
  /** Decision 6: nudge texts, the hub guest banner among them. */
  readonly nudges: boolean;
  /** issue 110: `off-locked` = the online status is off and its Settings row is absent. */
  readonly onlineLocked: boolean;
}

/** The raw `policy` object of `GET /api/me`; null = no session or no answer. */
async function rawPolicy(
  endpoint: string,
  tokens: Pick<TokenStore, 'get'>,
  fetchFn: typeof fetch,
): Promise<Record<string, unknown> | null> {
  try {
    const token = await tokens.get();
    if (token === null) return null;
    const res = await fetchFn(`${endpoint}/api/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const p = ((await res.json().catch(() => null)) as { policy?: unknown } | null)?.policy;
    return typeof p === 'object' && p !== null ? (p as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Null = no session or no answer; callers then keep the adult defaults the server would refuse anyway. */
export async function loadPolicy(
  endpoint: string,
  tokens: Pick<TokenStore, 'get'>,
  fetchFn: typeof fetch = fetch,
): Promise<PlayerPolicy | null> {
  const p = await rawPolicy(endpoint, tokens, fetchFn);
  if (p === null) return null;
  return { nudges: p['nudges'] !== false, onlineLocked: p['onlineStatus'] === 'off-locked' };
}

/** Decision 7: minutes of continuous play before the break reminder (13–17); null = none or no answer. */
export async function breakReminderMinutes(
  endpoint: string,
  tokens: Pick<TokenStore, 'get'>,
  fetchFn: typeof fetch = fetch,
): Promise<number | null> {
  const m = (await rawPolicy(endpoint, tokens, fetchFn))?.['breakReminderMin'];
  return Number.isSafeInteger(m) && (m as number) > 0 ? (m as number) : null;
}

/** `GET|PUT /api/profile/show-online` → `{ show }` (issue 110 decision 6); null = no answer or refused. */
export async function showOnline(
  endpoint: string,
  tokens: Pick<TokenStore, 'get'>,
  show?: boolean,
  fetchFn: typeof fetch = fetch,
): Promise<boolean | null> {
  try {
    const token = await tokens.get();
    if (token === null) return null;
    const res = await fetchFn(`${endpoint}/api/profile/show-online`, {
      method: show === undefined ? 'GET' : 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(show === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(show === undefined ? {} : { body: JSON.stringify({ show }) }),
    });
    if (!res.ok) return null;
    const v = ((await res.json().catch(() => null)) as { show?: unknown } | null)?.show;
    return typeof v === 'boolean' ? v : null;
  } catch {
    return null;
  }
}

/**
 * Safety audit r1 M4 (D335): when moderation replaced this player's nick in the last 30 days (`GET /api/me` →
 * `nickReplacedAt`); null = not replaced, no session or no answer.
 */
export async function nickReplacedAt(
  endpoint: string,
  tokens: Pick<TokenStore, 'get'>,
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const token = await tokens.get();
    if (token === null) return null;
    const res = await fetchFn(`${endpoint}/api/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const at = ((await res.json().catch(() => null)) as { nickReplacedAt?: unknown } | null)
      ?.nickReplacedAt;
    return typeof at === 'string' && !Number.isNaN(Date.parse(at)) ? at : null;
  } catch {
    return null;
  }
}

export interface ModerationNotices {
  readonly suspension: {
    readonly until: string;
    readonly reason: 'nick' | 'contact' | 'behavior' | 'other';
  } | null;
  readonly reportOutcome: {
    readonly at: string;
    readonly status: 'actioned' | 'dismissed';
  } | null;
}

const isDate = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/** D769, D770: the player's own suspension and the outcome of their last report (`GET /api/me`); null = no answer. */
export async function moderationNotices(
  endpoint: string,
  tokens: Pick<TokenStore, 'get'>,
  fetchFn: typeof fetch = fetch,
): Promise<ModerationNotices | null> {
  try {
    const token = await tokens.get();
    if (token === null) return null;
    const res = await fetchFn(`${endpoint}/api/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as {
      suspension?: { until?: unknown; reason?: unknown };
      reportOutcome?: { at?: unknown; status?: unknown };
    } | null;
    const { until, reason } = body?.suspension ?? {};
    const { at, status } = body?.reportOutcome ?? {};
    return {
      suspension: isDate(until)
        ? {
            until,
            reason:
              reason === 'nick' || reason === 'contact' || reason === 'behavior' ? reason : 'other',
          }
        : null,
      reportOutcome:
        isDate(at) && (status === 'actioned' || status === 'dismissed') ? { at, status } : null,
    };
  } catch {
    return null;
  }
}
