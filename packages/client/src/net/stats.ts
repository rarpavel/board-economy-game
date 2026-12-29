/** З650: the player's own numbers for «Профіль» (server `GET /api/profile/stats`). */
import type { RoleId } from '@rollisle/engine';

const ROLES: readonly RoleId[] = [
  'builder',
  'negotiator',
  'auctioneer',
  'logist',
  'financier',
  'traveler',
];

export interface ProfileStats {
  readonly matches: number;
  readonly wins: number;
  /** Null without a role, or for a role this client does not know yet. */
  readonly role: RoleId | null;
  /** How many times other players paid this player rent. */
  readonly rents: number;
  /** З651: the largest single rent received; absent when there is none to show. */
  readonly topRent?: number;
}

const isCount = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;

export function parseStats(body: unknown): ProfileStats | null {
  if (typeof body !== 'object' || body === null) return null;
  const { matches, wins, role, rents, topRent } = body as Record<string, unknown>;
  if (!isCount(matches) || !isCount(wins) || !isCount(rents)) return null;
  return {
    matches,
    wins,
    rents,
    role: ROLES.find((r) => r === role) ?? null,
    ...(isCount(topRent) && topRent > 0 ? { topRent } : {}),
  };
}

/** Null when there is no answer (no connection, or no database behind the server). */
export async function loadStats(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<ProfileStats | null> {
  try {
    const res = await fetchFn(`${endpoint}/api/profile/stats`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.ok ? parseStats(await res.json().catch(() => null)) : null;
  } catch {
    return null;
  }
}
