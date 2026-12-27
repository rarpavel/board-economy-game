/**
 * Retention audit r2 M5 (З265): the last finished matches of «Профіль» (server `GET /api/profile/matches` →
 * `{ matches: [{ matchId, place, xp, people, finishedAt }] }`, newest first, at most 5).
 */
export interface HistoryEntry {
  readonly matchId: string;
  readonly place: number;
  readonly xp: number;
  /** People in the match, this player included; 1 = with bots only. */
  readonly people: number;
  readonly finishedAt: Date;
  /** Retention audit r3 (З423): the match gave 0 XP because a bot played most of the player's turns. */
  readonly zero?: 'byBot';
}

const MAX = 5;

export function parseHistory(body: unknown): HistoryEntry[] | null {
  const list = ((body ?? null) as { matches?: unknown } | null)?.matches;
  if (!Array.isArray(list)) return null;
  const out: HistoryEntry[] = [];
  for (const raw of list.slice(0, MAX)) {
    if (typeof raw !== 'object' || raw === null) return null;
    const { matchId, place, xp, people, finishedAt, zero } = raw as Record<string, unknown>;
    if (typeof matchId !== 'string' || typeof finishedAt !== 'string') return null;
    if (!Number.isInteger(place) || (place as number) < 1) return null;
    if (!Number.isInteger(xp) || (xp as number) < 0) return null;
    if (!Number.isInteger(people) || (people as number) < 1) return null;
    const at = new Date(finishedAt);
    if (Number.isNaN(at.getTime())) return null;
    out.push({
      matchId,
      place: place as number,
      xp: xp as number,
      people: people as number,
      finishedAt: at,
      ...(zero === 'byBot' ? { zero: 'byBot' as const } : {}),
    });
  }
  return out;
}

/** Null when there is no answer (no connection, or no database behind the server). */
export async function loadHistory(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<HistoryEntry[] | null> {
  try {
    const res = await fetchFn(`${endpoint}/api/profile/matches`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.ok ? parseHistory(await res.json().catch(() => null)) : null;
  } catch {
    return null;
  }
}
