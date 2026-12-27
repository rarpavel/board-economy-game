/**
 * Network audit r1 H3: the match in play that holds this session's seat (`GET /api/me/match`), so a new tab, a
 * restarted browser or another device signed in to the same session can come back to it. Any failure reads as none.
 */
const MATCH_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function fetchMyMatch(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
  const r = await askMyMatch(endpoint, token, fetchFn);
  return r === UNREACHABLE ? null : r;
}

/** Network audit r2 N4: no answer from the server (offline, or the server cannot be reached); ask again later. */
export const UNREACHABLE = 'unreachable';

/** As `fetchMyMatch`, but tells «no answer» (`UNREACHABLE`) apart from «no match» (null). */
export async function askMyMatch(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<string | null | typeof UNREACHABLE> {
  const r = await askMyReturn(endpoint, token, fetchFn);
  return r === null || r === UNREACHABLE ? r : r.matchId;
}

/** Where the hub can take the player back: a match, or a waiting room before its start (network audit r2 N10). */
export interface MyReturn {
  readonly matchId: string;
  readonly waiting: boolean;
  /** Scenario audit r7 group 3 L-2 (spec §25 З446): the asked room code is the one this match started from. */
  readonly sameRoom?: boolean;
}

/** As `askMyMatch`, and whether the room is still a waiting room (an older server never says so). */
export async function askMyReturn(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
  /** A friend's link code: the answer says whether it leads into this very match. */
  code: string | null = null,
): Promise<MyReturn | null | typeof UNREACHABLE> {
  return (await askMyReturnPending(endpoint, token, fetchFn, code)).answer;
}

/**
 * As `askMyReturn`; `pending` = no room answers, but a live match on another machine still holds the seat (backlog
 * D09, spec §25 З457): worth asking again a while. An older server never says so.
 */
export async function askMyReturnPending(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
  code: string | null = null,
): Promise<{ readonly answer: MyReturn | null | typeof UNREACHABLE; readonly pending: boolean }> {
  try {
    const query = code === null ? '' : `?code=${encodeURIComponent(code)}`;
    const res = await fetchFn(`${endpoint}/api/me/match${query}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status >= 500) return { answer: UNREACHABLE, pending: false };
    if (!res.ok) return { answer: null, pending: false };
    const body = (await res.json()) as {
      matchId?: unknown;
      waiting?: unknown;
      sameRoom?: unknown;
      pending?: unknown;
    } | null;
    const id = body?.matchId;
    if (typeof id !== 'string' || !MATCH_ID.test(id))
      return { answer: null, pending: body?.pending === true };
    return {
      answer: {
        matchId: id,
        waiting: body?.waiting === true,
        ...(body?.sameRoom === true ? { sameRoom: true } : {}),
      },
      pending: false,
    };
  } catch {
    return { answer: UNREACHABLE, pending: false };
  }
}
