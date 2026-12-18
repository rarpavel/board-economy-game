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

/**
 * The invitee after onboarding asks where a `/c/{id}` link leads (`GET /api/invites/{id}`, with the session): the match
 * id, or null for an unknown, used or expired link and any other answer. A 401 throws `{ code: 401 }` for withGuest.
 */
export async function openCall(
  endpoint: string,
  token: string,
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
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
    return body?.kind === 'call_friend' &&
      typeof body.matchId === 'string' &&
      ROOM_ID.test(body.matchId)
      ? body.matchId
      : null;
  } catch (e) {
    if ((e as { code?: unknown }).code === 401) throw e;
    return null;
  }
}

/** «Поділитися» of a friend code (issue 110 decision 4, UX v2 §3): `/f/{code}` opens «Додати» with the code filled. */
export function friendFromUrl(pathname: string): string | null {
  const raw = /^\/f\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (raw === undefined) return null;
  try {
    return normaliseCode(decodeURIComponent(raw));
  } catch {
    return null;
  }
}
