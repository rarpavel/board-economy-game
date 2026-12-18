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
