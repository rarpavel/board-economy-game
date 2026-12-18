/**
 * Web push API client (issue 120 decisions 1, 2, 8; server PR 315):
 * - `GET /api/push/key` → `{ publicKey }`; 404 = push is not configured on this server.
 * - `POST /api/push/subscriptions` with the browser's `PushSubscription.toJSON()` → 204.
 * - `DELETE /api/push/subscriptions` `{ endpoint }` (this browser) or `{ all: true }` («Вимкнути все») → 204.
 * - `GET` / `PUT /api/push/prefs` → `{ friends, weekly, yourTurn, subscribed }`.
 * Every answer is checked; anything else reads as «no connection» (null / false).
 */
export interface PushPrefs {
  readonly friends: boolean;
  readonly weekly: boolean;
  readonly yourTurn: boolean;
  /** The user has at least one browser subscribed. */
  readonly subscribed: boolean;
  /** 13–17 (D191; issue 120 decision 7). The server sends `minor: true` only; no field = adult. */
  readonly minor: boolean;
}

export type PushPrefSwitch = 'friends' | 'weekly' | 'yourTurn';

/** The subscription fields the server reads (`PushSubscription.toJSON()`). */
export interface PushSubscriptionBody {
  readonly endpoint: string;
  readonly keys: { readonly p256dh: string; readonly auth: string };
}

export function parsePushPrefs(body: unknown): PushPrefs | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  const { friends, weekly, yourTurn, subscribed, minor } = b;
  if (
    typeof friends !== 'boolean' ||
    typeof weekly !== 'boolean' ||
    typeof yourTurn !== 'boolean' ||
    typeof subscribed !== 'boolean'
  )
    return null;
  return {
    friends,
    weekly,
    yourTurn,
    subscribed,
    minor: minor === true,
  };
}

/** The VAPID key without a session; null when push is off on the server or the answer is not a key. */
export async function pushKey(
  endpoint: string,
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const res = await fetchFn(`${endpoint}/api/push/key`);
    if (!res.ok) return null;
    const key = ((await res.json().catch(() => null)) as { publicKey?: unknown } | null)?.publicKey;
    return typeof key === 'string' && /^[A-Za-z0-9_-]{40,200}={0,2}$/.test(key) ? key : null;
  } catch {
    return null;
  }
}

export class PushApi {
  private readonly endpoint: string;
  private readonly token: string;
  private readonly fetchFn: typeof fetch;

  constructor(endpoint: string, token: string, fetchFn: typeof fetch = fetch) {
    this.endpoint = endpoint;
    this.token = token;
    this.fetchFn = fetchFn;
  }

  private async call(path: string, method: string, body?: unknown): Promise<Response | null> {
    try {
      // A local, so the browser's fetch is not called with this object as `this` (Illegal invocation).
      const fetchFn = this.fetchFn;
      return await fetchFn(`${this.endpoint}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.token}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      return null;
    }
  }

  async prefs(): Promise<PushPrefs | null> {
    const res = await this.call('/api/push/prefs', 'GET');
    if (res === null || !res.ok) return null;
    return parsePushPrefs(await res.json().catch(() => null));
  }

  async setPref(name: PushPrefSwitch, on: boolean): Promise<PushPrefs | null> {
    const res = await this.call('/api/push/prefs', 'PUT', { [name]: on });
    if (res === null || !res.ok) return null;
    return parsePushPrefs(await res.json().catch(() => null));
  }

  async subscribe(sub: PushSubscriptionBody): Promise<boolean> {
    const res = await this.call('/api/push/subscriptions', 'POST', {
      endpoint: sub.endpoint,
      keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    });
    return res !== null && res.ok;
  }

  /** `endpoint` = this browser only; null = every browser of the user («Вимкнути все»). */
  async unsubscribe(endpoint: string | null): Promise<boolean> {
    const res = await this.call(
      '/api/push/subscriptions',
      'DELETE',
      endpoint === null ? { all: true } : { endpoint },
    );
    return res !== null && res.ok;
  }
}
