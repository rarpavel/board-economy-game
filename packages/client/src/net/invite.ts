/**
 * Room invite links (#99 decisions 1–3): `/r/{code}?i={inviteId}` from the invites API, the old `?room=CODE` still
 * read. The host's link comes from `POST /api/invites`; an invitee refused by the age gate tells the room through
 * `POST /api/invites/{id}/blocked` with no body, so the host sees «Гравець не може приєднатися» (D148).
 */
import { normaliseCode } from './connection.ts';

/** Same shape as the server's invite id: 10 letters or digits. */
const INVITE_ID = /^[0-9A-Za-z]{10}$/;

export interface InviteTarget {
  readonly code: string;
  /** Null for a bare code (`?room=` or `/r/CODE` without `i`). */
  readonly inviteId: string | null;
}

/** The room an address points to, or null. */
export function inviteFromUrl(pathname: string, search: string): InviteTarget | null {
  const params = new URLSearchParams(search);
  const path = /^\/r\/([^/]+)\/?$/.exec(pathname);
  const raw = path?.[1] ?? params.get('room');
  if (raw === null || raw === undefined) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const code = normaliseCode(decoded);
  if (code === null) return null;
  const id = params.get('i');
  return { code, inviteId: id !== null && INVITE_ID.test(id) ? id : null };
}

/** The host's link: from the API when it answers, else the bare code link (the room still opens by code). */
export async function createInviteLink(
  endpoint: string,
  token: string | null,
  roomId: string,
  origin: string,
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
  if (token === null) return null;
  try {
    const res = await fetchFn(`${endpoint}/api/invites`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ kind: 'link', roomId }),
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as { path?: unknown } | null;
    const path = body?.path;
    return typeof path === 'string' && path.startsWith('/r/') ? `${origin}${path}` : null;
  } catch {
    return null;
  }
}

/** Fire and forget: nothing about the invitee goes with it. */
export function reportBlocked(
  endpoint: string,
  inviteId: string,
  fetchFn: typeof fetch = fetch,
): void {
  void fetchFn(`${endpoint}/api/invites/${inviteId}/blocked`, { method: 'POST' }).catch(() => {});
}

/** «Покликати друга» (issue 99 decision 4, D19): the `/c/{id}` link of a bot seat, or null. */
const CALL_PATH = /^\/c\/([0-9A-Za-z]{10})\/?$/;

export function callFromUrl(pathname: string): string | null {
  return CALL_PATH.exec(pathname)?.[1] ?? null;
}

const CALL_ID = /^[0-9A-Za-z]{10}$/;

/**
 * The «Покликати друга» link of this page: the `/c/{id}` path, or `?call={id}` on the copy of another build
 * (`/b/<build>/`, network audit r4 M3), where the call link is carried when its match runs on an older server.
 */
export function callFromLocation(pathname: string, search: string): string | null {
  const path = callFromUrl(pathname);
  if (path !== null) return path;
  const id = new URLSearchParams(search).get('call');
  return id !== null && CALL_ID.test(id) ? id : null;
}

/**
 * Scenario audit r1 group 4 M2: before a new person's onboarding, is this `/c/` link already used or closed? Asks the
 * session-free preview; true only for its 404, so a network error or a 429 never hides a working invite.
 */
export async function callLinkGone(
  endpoint: string,
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const res = await fetchFn(`${endpoint}/api/invites/${id}/preview`);
    return res.status === 404;
  } catch {
    return false;
  }
}

export type CallLink = { readonly link: string } | { readonly refused: 'notCallable' | 'failed' };

/** A person of a running match asks for a one-time link to a bot seat (`POST /api/invites` kind `call_friend`). */
export async function createCallLink(
  endpoint: string,
  token: string | null,
  matchId: string,
  seat: number,
  origin: string,
  fetchFn: typeof fetch = fetch,
): Promise<CallLink> {
  if (token === null) return { refused: 'failed' };
  try {
    const res = await fetchFn(`${endpoint}/api/invites`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ kind: 'call_friend', roomId: matchId, seat }),
    });
    if (res.status === 409) return { refused: 'notCallable' };
    if (!res.ok) return { refused: 'failed' };
    const body = (await res.json().catch(() => null)) as { path?: unknown } | null;
    const path = body?.path;
    return typeof path === 'string' && callFromUrl(path) !== null
      ? { link: `${origin}${path}` }
      : { refused: 'failed' };
  } catch {
    return { refused: 'failed' };
  }
}

/** A Colyseus room id, as the server hands it out. */
const ROOM_ID = /^[\x21-\x7e]{1,64}$/;

/** Where a `/c/{id}` link leads: a bot's seat now (issue 99 «Покликати друга») or the rematch of a match («Реванш разом»). */
export interface InviteLead {
  readonly kind: 'call_friend' | 'rematch';
  readonly matchId: string;
}

/**
 * The invitee after onboarding asks where a `/c/{id}` link leads (`GET /api/invites/{id}`, with the session), or null
 * for an unknown, used or expired link and any other answer. A 401 throws `{ code: 401 }` for withGuest.
 */
export async function openInvite(
  endpoint: string,
  token: string,
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<InviteLead | null> {
  if (!INVITE_ID.test(id)) return null;
  try {
    const res = await fetchFn(`${endpoint}/api/invites/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    // A token the server no longer knows: the caller's withGuest signs in again and retries.
    if (res.status === 401) throw Object.assign(new Error('unauthorized'), { code: 401 });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as {
      kind?: unknown;
      matchId?: unknown;
    } | null;
    return (body?.kind === 'call_friend' || body?.kind === 'rematch') &&
      typeof body.matchId === 'string' &&
      ROOM_ID.test(body.matchId)
      ? { kind: body.kind, matchId: body.matchId }
      : null;
  } catch (e) {
    if ((e as { code?: unknown }).code === 401) throw e;
    return null;
  }
}

/** The match id of a «Покликати друга» link only (see openInvite). */
export async function openCall(
  endpoint: string,
  token: string,
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
  const lead = await openInvite(endpoint, token, id, fetchFn);
  return lead?.kind === 'call_friend' ? lead.matchId : null;
}

export type RematchLink =
  { readonly link: string } | { readonly refused: 'notInvitable' | 'failed' };

/**
 * «Реванш разом» (D19, issue 99 decision 4): from half of the match clock (spec З35) or on the results, a reusable link that seats a friend in
 * this match's rematch. 409 = no bot seat left for a guest, the clock not yet at half, or «Перша гра».
 */
export async function createRematchLink(
  endpoint: string,
  token: string | null,
  matchId: string,
  origin: string,
  fetchFn: typeof fetch = fetch,
): Promise<RematchLink> {
  if (token === null) return { refused: 'failed' };
  try {
    const res = await fetchFn(`${endpoint}/api/invites`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ kind: 'rematch', roomId: matchId }),
    });
    if (res.status === 409) return { refused: 'notInvitable' };
    if (!res.ok) return { refused: 'failed' };
    const body = (await res.json().catch(() => null)) as { path?: unknown } | null;
    const path = body?.path;
    return typeof path === 'string' && callFromUrl(path) !== null
      ? { link: `${origin}${path}` }
      : { refused: 'failed' };
  } catch {
    return { refused: 'failed' };
  }
}

/** The friend's place in a rematch: waiting for the vote, the new room, or no rematch / no seat (`gone`). */
export type RematchStatus =
  | {
      readonly status: 'waiting';
      /** Scenario audit r1 group 4 M8: the friend's match clock and limit, when the server knows them. */
      readonly clockMs?: number;
      readonly limitMs?: number;
      /** З466: who is at that table, by public name. */
      readonly names?: readonly string[];
      /** З466: the match is over; how long the rematch vote can still run. */
      readonly endsInMs?: number;
    }
  | { readonly status: 'ready'; readonly roomId: string }
  | { readonly status: 'gone' };

/**
 * Accepts a «Реванш разом» link (`accept`: POST) or asks how it stands (GET, every ~2 s). A 403 (no seat, already in
 * the match, a block) and a gone rematch both read as `gone`; null is a network failure (try again).
 */
export async function rematchStatus(
  endpoint: string,
  token: string,
  id: string,
  accept: boolean,
  fetchFn: typeof fetch = fetch,
  hidden = false,
): Promise<RematchStatus | null> {
  if (!INVITE_ID.test(id)) return { status: 'gone' };
  try {
    const res = await fetchFn(`${endpoint}/api/invites/${id}/rematch${hidden ? '?hidden=1' : ''}`, {
      method: accept ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 403 || res.status === 404) return { status: 'gone' };
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as {
      status?: unknown;
      roomId?: unknown;
      clockMs?: unknown;
      limitMs?: unknown;
      names?: unknown;
      endsInMs?: unknown;
    } | null;
    if (body?.status === 'waiting') {
      const { clockMs, limitMs, endsInMs } = body;
      const names = Array.isArray(body.names)
        ? body.names.filter((n): n is string => typeof n === 'string' && n !== '')
        : [];
      const table = {
        ...(names.length > 0 ? { names } : {}),
        ...(Number.isSafeInteger(endsInMs) && (endsInMs as number) >= 0
          ? { endsInMs: endsInMs as number }
          : {}),
      };
      return Number.isSafeInteger(clockMs) &&
        Number.isSafeInteger(limitMs) &&
        (clockMs as number) >= 0 &&
        (limitMs as number) > 0
        ? { status: 'waiting', clockMs: clockMs as number, limitMs: limitMs as number, ...table }
        : { status: 'waiting', ...table };
    }
    if (body?.status === 'ready' && typeof body.roomId === 'string' && ROOM_ID.test(body.roomId)) {
      return { status: 'ready', roomId: body.roomId };
    }
    return body?.status === 'gone' ? { status: 'gone' } : null;
  } catch {
    return null;
  }
}

/** «Поділитися» of a friend code (issue 110 decision 4, UX v2 §3): `/f/{code}` opens «Додати» with the code filled. */
/** The weekly league push (issue 115) opens `/league`. */
export function leagueFromUrl(pathname: string): boolean {
  return /^\/league\/?$/.test(pathname);
}

export function friendFromUrl(pathname: string): string | null {
  const raw = /^\/f\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (raw === undefined) return null;
  try {
    return normaliseCode(decodeURIComponent(raw));
  } catch {
    return null;
  }
}
