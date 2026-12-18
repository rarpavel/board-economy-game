/**
 * Friends API client (issue 110 decisions 3–6, server PR 278): the list with status, incoming requests, requests by
 * code, accept / decline, remove. Every answer is checked; anything else reads as «no connection».
 */
export type FriendStatus =
  | { readonly kind: 'online' }
  | { readonly kind: 'inMatch'; readonly minutes: number }
  | { readonly kind: 'lastSeen'; readonly days: number }
  | { readonly kind: 'hidden' };

export interface Friend {
  readonly userId: string;
  readonly nick: string;
  readonly tag: number | null;
  readonly status: FriendStatus;
}

export interface IncomingRequest {
  readonly id: string;
  readonly nick: string;
  readonly tag: number | null;
}

/** Decision 8: a person from the last 10 matches; `matchId` null after 7 days (only the code adds them then). */
export interface RecentPlayer {
  readonly userId: string;
  readonly nick: string;
  readonly tag: number | null;
  readonly matchId: string | null;
}

export interface FriendsView {
  readonly code: string;
  readonly tag: number | null;
  readonly friends: readonly Friend[];
  readonly incoming: readonly IncomingRequest[];
}

export type RequestRefusal =
  | 'ownCode'
  | 'notFound'
  | 'alreadyFriends'
  | 'requestOpen'
  | 'notShared'
  | 'limit'
  | 'rate'
  | 'failed';

export type RequestResult =
  { readonly ok: 'sent' | 'accepted' } | { readonly refused: RequestRefusal };

/** A uuid: request ids and match ids. */
const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REFUSALS = new Set<string>([
  'ownCode',
  'notFound',
  'alreadyFriends',
  'requestOpen',
  'notShared',
  'limit',
]);

const str = (v: unknown, max = 64): string | null =>
  typeof v === 'string' && v.length > 0 && v.length <= max ? v : null;
const tagOf = (v: unknown): number | null =>
  Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 9999 ? (v as number) : null;
const count = (v: unknown): number | null =>
  Number.isInteger(v) && (v as number) >= 0 ? (v as number) : null;

function statusOf(v: unknown): FriendStatus {
  const s = (v ?? {}) as Record<string, unknown>;
  if (s['kind'] === 'online') return { kind: 'online' };
  const minutes = count(s['minutes']);
  if (s['kind'] === 'inMatch' && minutes !== null) return { kind: 'inMatch', minutes };
  const days = count(s['days']);
  if (s['kind'] === 'lastSeen' && days !== null) return { kind: 'lastSeen', days };
  return { kind: 'hidden' };
}

export function parseFriends(body: unknown): FriendsView | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  const code = str(b['code'], 16);
  if (code === null || !Array.isArray(b['friends']) || !Array.isArray(b['incoming'])) return null;
  const friends: Friend[] = [];
  for (const f of b['friends'] as unknown[]) {
    const r = (f ?? {}) as Record<string, unknown>;
    const userId = str(r['userId']);
    const nick = str(r['nick']);
    if (userId === null || nick === null) continue;
    friends.push({ userId, nick, tag: tagOf(r['tag']), status: statusOf(r['status']) });
  }
  const incoming: IncomingRequest[] = [];
  for (const q of b['incoming'] as unknown[]) {
    const r = (q ?? {}) as Record<string, unknown>;
    const id = str(r['id']);
    const nick = str(r['nick']);
    if (id === null || !REQUEST_ID.test(id) || nick === null) continue;
    incoming.push({ id, nick, tag: tagOf(r['tag']) });
  }
  return { code, tag: tagOf(b['tag']), friends, incoming };
}

export function parseRecent(body: unknown): RecentPlayer[] | null {
  const players = ((body ?? null) as { players?: unknown } | null)?.players;
  if (!Array.isArray(players)) return null;
  const out: RecentPlayer[] = [];
  for (const p of players as unknown[]) {
    const r = (p ?? {}) as Record<string, unknown>;
    const userId = str(r['userId']);
    const nick = str(r['nick']);
    if (userId === null || nick === null) continue;
    const m = r['matchId'];
    out.push({
      userId,
      nick,
      tag: tagOf(r['tag']),
      matchId: typeof m === 'string' && REQUEST_ID.test(m) ? m : null,
    });
  }
  return out;
}

/** UX v2 §4.1: online first, then the rest (the server keeps its order within each). */
export function sortFriends(list: readonly Friend[]): Friend[] {
  const rank = (f: Friend): number =>
    f.status.kind === 'online' ? 0 : f.status.kind === 'inMatch' ? 1 : 2;
  return list
    .map((f, i) => ({ f, i }))
    .sort((a, b) => rank(a.f) - rank(b.f) || a.i - b.i)
    .map(({ f }) => f);
}

export class FriendsApi {
  private readonly endpoint: string;
  private readonly token: string;
  private readonly fetchFn: typeof fetch;

  constructor(endpoint: string, token: string, fetchFn: typeof fetch = fetch) {
    this.endpoint = endpoint;
    this.token = token;
    this.fetchFn = fetchFn;
  }

  private async call(path: string, init: RequestInit = {}): Promise<Response | null> {
    try {
      // A local, so the browser's fetch is not called with this object as `this` (Illegal invocation).
      const fetchFn = this.fetchFn;
      return await fetchFn(`${this.endpoint}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${this.token}`,
          ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
      });
    } catch {
      return null;
    }
  }

  async load(): Promise<FriendsView | null> {
    const res = await this.call('/api/friends');
    if (res === null || !res.ok) return null;
    return parseFriends(await res.json().catch(() => null));
  }

  async requestByCode(code: string, source: 'code' | 'link' = 'code'): Promise<RequestResult> {
    return this.request({ source, code });
  }

  private async request(payload: Record<string, string>): Promise<RequestResult> {
    const res = await this.call('/api/friends/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res === null) return { refused: 'failed' };
    if (res.status === 429) return { refused: 'rate' };
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok && (body?.['ok'] === 'sent' || body?.['ok'] === 'accepted'))
      return { ok: body['ok'] };
    const refused = body?.['refused'];
    return {
      refused:
        typeof refused === 'string' && REFUSALS.has(refused)
          ? (refused as RequestRefusal)
          : 'failed',
    };
  }

  async recent(): Promise<RecentPlayer[] | null> {
    const res = await this.call('/api/friends/recent');
    if (res === null || !res.ok) return null;
    return parseRecent(await res.json().catch(() => null));
  }

  /** One tap after a shared match (decision 3): the other side confirms. */
  async requestAfterGame(toUserId: string, matchId: string): Promise<RequestResult> {
    return this.request({ source: 'after_game', toUserId, matchId });
  }

  /** Decision 5: removes friendship and requests both ways; nobody is told. */
  async block(userId: string): Promise<boolean> {
    const res = await this.call('/api/blocks', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
    return res?.ok === true;
  }

  /** `matchId` ties a report from the player card or the results to the match it came from. */
  async report(
    userId: string,
    kind: 'nick' | 'request' | 'invite',
    matchId: string | null = null,
  ): Promise<boolean> {
    const res = await this.call('/api/reports', {
      method: 'POST',
      body: JSON.stringify(matchId === null ? { userId, kind } : { userId, kind, matchId }),
    });
    return res?.ok === true;
  }

  async decide(id: string, accept: boolean): Promise<boolean> {
    if (!REQUEST_ID.test(id)) return false;
    const res = await this.call(`/api/friends/requests/${id}/${accept ? 'accept' : 'decline'}`, {
      method: 'POST',
    });
    return res?.ok === true;
  }

  async remove(userId: string): Promise<boolean> {
    const res = await this.call(`/api/friends/${encodeURIComponent(userId)}`, { method: 'DELETE' });
    return res?.ok === true;
  }
}
