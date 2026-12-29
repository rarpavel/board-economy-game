/**
 * Friends API client (issue 110 decisions 3–6, server PR 278): the list with status, incoming requests, requests by
 * code, accept / decline, remove. Every answer is checked; anything else reads as «no connection».
 */
import { MAX_ROOM_SEATS, MIN_ROOM_SEATS } from '@rollisle/protocol';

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
  /** З930: the match of this friend the caller may watch right now. */
  readonly watch?: string;
}

export interface IncomingRequest {
  readonly id: string;
  /** D314: the sender, for «Заблокувати» and «Поскаржитися на запит» on the row; null from an older server. */
  readonly fromUserId: string | null;
  readonly nick: string;
  readonly tag: number | null;
}

/** Decision 8: a person from the last 10 matches; `matchId` null after 7 days (only the code adds them then). */
export interface RecentPlayer {
  readonly userId: string;
  /** Null for a 13–17 player (D191, D336): the row says `ui.friends.recentNoNick` instead. */
  readonly nick: string | null;
  readonly tag: number | null;
  readonly matchId: string | null;
}

/** Safety audit r1 C2 (D310): who may send this player a friend request. */
export type RequestsFrom = 'all' | 'played' | 'off';

export interface FriendsView {
  readonly code: string;
  /** Null when the server did not say (an older server): the choice is not shown then. */
  readonly requestsFrom: RequestsFrom | null;
  readonly tag: number | null;
  readonly friends: readonly Friend[];
  readonly incoming: readonly IncomingRequest[];
  /** Safety audit r1 M2 (D323): players this user blocked, latest first; empty from an older server. */
  readonly blocked: readonly BlockedPlayer[];
  /** Clarity audit r3 M13 (D443): friends already seated in the room asked about with `load(roomId)`. */
  readonly seated: readonly string[];
}

export interface BlockedPlayer {
  readonly userId: string;
  /** Null for a player of 13–17 (D336): the row says «Заблокований гравець». */
  readonly nick: string | null;
  readonly tag: number | null;
}

/** Scenario audit r2 group 4 H-1: who a shared friend link adds. */
export type CodeOwner =
  | { readonly own: true }
  | { readonly own: false; readonly nick: string | null; readonly tag: number | null };

export type RequestRefusal =
  | 'ownCode'
  | 'notFound'
  | 'alreadyFriends'
  | 'requestOpen'
  | 'notShared'
  | 'limit'
  | 'closed'
  | 'suspended'
  | 'rate'
  | 'failed';

export type RequestResult =
  { readonly ok: 'sent' | 'accepted' } | { readonly refused: RequestRefusal };

/** Issue 110 decision 7: a friend's room invite in the hub inbox. `nick` is null for a 13–17 inviter (D191). */
export interface InboxInvite {
  readonly id: string;
  readonly nick: string | null;
  readonly tag: number | null;
  readonly expiresAt: string;
}

/** Spec §25 З730: friends of the latest match with friends who can be invited now, and that match's seats. */
export interface Company {
  readonly seats: number;
  readonly friends: readonly { readonly userId: string; readonly nick: string }[];
  /** An open room invite to this player from one of them: joined instead of opening a second room. */
  readonly invite: string | null;
}

export type RoomInviteResult =
  { readonly ok: true } | { readonly refused: 'notFriends' | 'inMatch' | 'notWaiting' | 'failed' };

/** Same shape as the server's invite id: 10 letters or digits. */
const INVITE_ID = /^[0-9A-Za-z]{10}$/;

/** A uuid: request ids and match ids. */
const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REFUSALS = new Set<string>([
  'ownCode',
  'notFound',
  'alreadyFriends',
  'requestOpen',
  'notShared',
  'limit',
  'closed',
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
    const watch = str(r['watch'], 64);
    friends.push({
      userId,
      nick,
      tag: tagOf(r['tag']),
      status: statusOf(r['status']),
      ...(watch === null ? {} : { watch }),
    });
  }
  const incoming: IncomingRequest[] = [];
  for (const q of b['incoming'] as unknown[]) {
    const r = (q ?? {}) as Record<string, unknown>;
    const id = str(r['id']);
    const nick = str(r['nick']);
    if (id === null || !REQUEST_ID.test(id) || nick === null) continue;
    incoming.push({ id, fromUserId: str(r['fromUserId']), nick, tag: tagOf(r['tag']) });
  }
  const blocked: BlockedPlayer[] = [];
  for (const x of Array.isArray(b['blocked']) ? (b['blocked'] as unknown[]) : []) {
    const r = (x ?? {}) as Record<string, unknown>;
    const userId = str(r['userId']);
    const nick = str(r['nick']);
    if (userId === null || (nick === null && r['nick'] !== null)) continue;
    blocked.push({ userId, nick, tag: nick === null ? null : tagOf(r['tag']) });
  }
  const from = b['requestsFrom'];
  const requestsFrom: RequestsFrom | null =
    from === 'all' || from === 'played' || from === 'off' ? from : null;
  const seated: string[] = [];
  for (const x of Array.isArray(b['seated']) ? (b['seated'] as unknown[]) : []) {
    const userId = str(x);
    if (userId !== null) seated.push(userId);
  }
  return { code, tag: tagOf(b['tag']), requestsFrom, friends, incoming, blocked, seated };
}

/** D771: who of the user's friends, request senders and blocked players sits in the match, by any name it uses. */
export interface KnownInMatch {
  readonly friends: ReadonlySet<string>;
  readonly incoming: ReadonlySet<string>;
  readonly blocked: ReadonlySet<string>;
}

/**
 * The ids of the friends list and, for those seated in the match, the seat references the room's `players` names
 * them by (`refs`). An older server sends no `refs` and names players by the id itself.
 */
export function parseKnownInMatch(body: unknown): KnownInMatch | null {
  const view = parseFriends(body);
  if (view === null) return null;
  const refs = new Map<string, string>();
  const list = (body as { refs?: unknown }).refs;
  for (const x of Array.isArray(list) ? (list as unknown[]) : []) {
    const r = (x ?? {}) as Record<string, unknown>;
    const userId = str(r['userId']);
    const ref = str(r['ref']);
    if (userId !== null && ref !== null) refs.set(userId, ref);
  }
  const named = (ids: readonly (string | null)[]): ReadonlySet<string> =>
    new Set(
      ids.flatMap((id) => {
        if (id === null) return [];
        const ref = refs.get(id);
        return ref === undefined ? [id] : [id, ref];
      }),
    );
  return {
    friends: named(view.friends.map((f) => f.userId)),
    incoming: named(view.incoming.map((r) => r.fromUserId)),
    blocked: named(view.blocked.map((b) => b.userId)),
  };
}

/** The invites of `GET /api/inbox`; null for any other answer. Requests are read on the «Друзі» screen. */
export function parseInbox(body: unknown): InboxInvite[] | null {
  const invites = (body as { invites?: unknown } | null)?.invites;
  if (!Array.isArray(invites)) return null;
  const out: InboxInvite[] = [];
  for (const v of invites as unknown[]) {
    const r = (v ?? {}) as Record<string, unknown>;
    const id = str(r['id']);
    const expiresAt = str(r['expiresAt']);
    if (id === null || !INVITE_ID.test(id) || expiresAt === null) continue;
    out.push({ id, nick: str(r['nick']), tag: tagOf(r['tag']), expiresAt });
  }
  return out;
}

export function parseRecent(body: unknown): RecentPlayer[] | null {
  const players = ((body ?? null) as { players?: unknown } | null)?.players;
  if (!Array.isArray(players)) return null;
  const out: RecentPlayer[] = [];
  for (const p of players as unknown[]) {
    const r = (p ?? {}) as Record<string, unknown>;
    const userId = str(r['userId']);
    const nick = str(r['nick']);
    if (userId === null || (nick === null && r['nick'] !== null)) continue;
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

/** Null when there is nobody to offer, and for any answer that is not one (an older server). */
export function parseCompany(body: unknown): Company | null {
  const b = (body ?? {}) as Record<string, unknown>;
  const c = (b['company'] ?? {}) as Record<string, unknown>;
  const seats = count(c['seats']);
  if (seats === null || seats < MIN_ROOM_SEATS || seats > MAX_ROOM_SEATS) return null;
  const friends = (Array.isArray(c['friends']) ? (c['friends'] as unknown[]) : []).flatMap((f) => {
    const r = (f ?? {}) as Record<string, unknown>;
    const userId = str(r['userId']);
    const nick = str(r['nick']);
    return userId === null || nick === null ? [] : [{ userId, nick }];
  });
  if (friends.length === 0) return null;
  const invite = str(b['invite']);
  return { seats, friends, invite: invite !== null && INVITE_ID.test(invite) ? invite : null };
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

  /** `roomId`: a room this user sits in; the answer then names the friends seated there too. */
  async load(roomId?: string): Promise<FriendsView | null> {
    const res = await this.call(
      roomId === undefined ? '/api/friends' : `/api/friends?room=${encodeURIComponent(roomId)}`,
    );
    if (res === null || !res.ok) return null;
    return parseFriends(await res.json().catch(() => null));
  }

  /** D771: the people this user knows, as the match `matchId` names them. */
  async knownInMatch(matchId: string): Promise<KnownInMatch | null> {
    const res = await this.call(`/api/friends?match=${encodeURIComponent(matchId)}`);
    if (res === null || !res.ok) return null;
    return parseKnownInMatch(await res.json().catch(() => null));
  }

  /** D310: stores who may send requests; false on any failure. */
  async setRequestsFrom(requestsFrom: RequestsFrom): Promise<boolean> {
    const res = await this.call('/api/friends/requests-from', {
      method: 'PUT',
      body: JSON.stringify({ requestsFrom }),
    });
    return res?.ok === true;
  }

  /** D310: a new friend code (the old one stops working); `limit` past 5 a day, null on any other failure. */
  async changeCode(): Promise<string | 'limit' | null> {
    const res = await this.call('/api/friends/code', { method: 'POST' });
    if (res?.status === 429) return 'limit';
    if (res === null || !res.ok) return null;
    return str(((await res.json().catch(() => null)) as { code?: unknown } | null)?.code, 16);
  }

  /**
   * Scenario audit r2 group 4 H-1: who a `/f/{code}` link adds. `nick` and `tag` are null when the server keeps them
   * (13–17, limited requests); null for an unknown code, a block, or any failure.
   */
  async ownerOfCode(code: string): Promise<CodeOwner | null> {
    const res = await this.call(`/api/friends/code/${encodeURIComponent(code)}`);
    if (res === null || !res.ok) return null;
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (body?.['own'] === true) return { own: true };
    if (body?.['own'] !== false) return null;
    return { own: false, nick: str(body['nick']), tag: tagOf(body['tag']) };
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
    // D313: moderation suspended this account for a while.
    if (res.status === 403 && body?.['error'] === 'suspended') return { refused: 'suspended' };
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

  /** З730: whom «Зіграти ще раз разом» calls; `failed` tells «no answer» from «nobody». */
  async company(): Promise<Company | null | 'failed'> {
    const res = await this.call('/api/friends/company');
    if (res === null || !res.ok) return 'failed';
    return parseCompany(await res.json().catch(() => null));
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

  /**
   * Safety audit r1 H3 (D314): blocks or reports a member of the waiting room `roomId` by seat; the server finds
   * the user, for a member of that room only.
   */
  async inRoom(
    roomId: string,
    slot: number,
    action: 'block' | 'nick' | 'request' | 'other',
  ): Promise<boolean> {
    const res =
      action === 'block'
        ? await this.call('/api/blocks', {
            method: 'POST',
            body: JSON.stringify({ roomId, slot }),
          })
        : await this.call('/api/reports', {
            method: 'POST',
            body: JSON.stringify({ roomId, slot, kind: action }),
          });
    return res?.ok === true;
  }

  /** Scenario audit r1 group 4 M6: lifts this user's own block (friendship does not come back). */
  async unblock(userId: string): Promise<boolean> {
    const res = await this.call('/api/blocks', {
      method: 'DELETE',
      body: JSON.stringify({ userId }),
    });
    return res?.ok === true;
  }

  /** `matchId` ties a report from the player card or the results to the match it came from. */
  async report(
    userId: string,
    kind: 'nick' | 'request' | 'invite' | 'behavior' | 'other',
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

  /** Decision 7: invites a friend to the waiting room this player sits in. */
  async inviteToRoom(userId: string, roomId: string): Promise<RoomInviteResult> {
    const res = await this.call(`/api/friends/${encodeURIComponent(userId)}/invite`, {
      method: 'POST',
      body: JSON.stringify({ roomId }),
    });
    if (res?.ok === true) return { ok: true };
    if (res?.status !== 409) return { refused: 'failed' };
    const refused = ((await res.json().catch(() => null)) as { refused?: unknown } | null)?.refused;
    return refused === 'notFriends' || refused === 'inMatch' || refused === 'notWaiting'
      ? { refused }
      : { refused: 'failed' };
  }

  async inbox(): Promise<InboxInvite[] | null> {
    return (await this.inboxWithRequests())?.invites ?? null;
  }

  /** The room invites and how many friend requests wait (scenario audit g6 G2-H2: the hub marks «Друзі»). */
  async inboxWithRequests(): Promise<{ invites: InboxInvite[]; requests: number } | null> {
    const res = await this.call('/api/inbox');
    if (res === null || !res.ok) return null;
    const body: unknown = await res.json().catch(() => null);
    const invites = parseInbox(body);
    if (invites === null) return null;
    const requests = (body as { requests?: unknown }).requests;
    return { invites, requests: Array.isArray(requests) ? requests.length : 0 };
  }

  /** «Приєднатися»: the room code to join by, or null (used, expired, gone, refused). */
  async acceptInvite(id: string): Promise<string | null> {
    if (!INVITE_ID.test(id)) return null;
    const res = await this.call(`/api/inbox/invites/${id}/accept`, { method: 'POST' });
    if (res === null || !res.ok) return null;
    return str(((await res.json().catch(() => null)) as { code?: unknown } | null)?.code, 16);
  }

  /** «Не зараз». */
  async dismissInvite(id: string): Promise<boolean> {
    if (!INVITE_ID.test(id)) return false;
    const res = await this.call(`/api/inbox/invites/${id}/dismiss`, { method: 'POST' });
    return res?.ok === true;
  }

  async remove(userId: string): Promise<boolean> {
    const res = await this.call(`/api/friends/${encodeURIComponent(userId)}`, { method: 'DELETE' });
    return res?.ok === true;
  }
}
