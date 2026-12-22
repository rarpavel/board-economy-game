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
  try {
    const res = await fetchFn(`${endpoint}/api/me/match`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const id = ((await res.json()) as { matchId?: unknown } | null)?.matchId;
    return typeof id === 'string' && MATCH_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}
