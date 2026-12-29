import { uk } from '../i18n/uk.ts';

/** The achievements (30 and, З910, one group for the fields) with progress and unlock date (`GET /api/profile/achievements`, issue 113 decision 7). */
export interface AchievementView {
  readonly id: string;
  readonly count: number;
  readonly target: number;
  /** ISO time, null while locked. */
  readonly unlockedAt: string | null;
  /** З910: the fields (skin ids) still missing from «every field»; only while locked. */
  readonly left?: readonly string[];
}

const ID = /^[GSCF]\d{2}$/;

export function parseAchievements(body: unknown): AchievementView[] | null {
  const { achievements, more } = (body ?? {}) as { achievements?: unknown; more?: unknown };
  if (!Array.isArray(achievements)) return null;
  // З960: the ids added later come apart from the first ones, so that older clients do not see them.
  const list: unknown[] = [...(achievements as unknown[]), ...(Array.isArray(more) ? more : [])];
  const out: AchievementView[] = [];
  for (const a of list) {
    if (typeof a !== 'object' || a === null) continue;
    const { id, count, target, unlockedAt, left } = a as Record<string, unknown>;
    if (typeof id !== 'string' || !ID.test(id)) continue;
    // An id this client has no text for (a newer server's) is left out.
    if (!(`meta.ach.${id}.name` in uk)) continue;
    if (!Number.isInteger(count) || !Number.isInteger(target)) continue;
    if (
      unlockedAt !== null &&
      (typeof unlockedAt !== 'string' || Number.isNaN(Date.parse(unlockedAt)))
    )
      continue;
    out.push({
      id,
      count: count as number,
      target: target as number,
      unlockedAt,
      ...(Array.isArray(left)
        ? { left: (left as unknown[]).filter((s): s is string => typeof s === 'string') }
        : {}),
    });
  }
  // The boards in order, «every field» last, wherever they came from; the other groups keep the server's order.
  const fields = out.filter((a) => a.id.startsWith('F')).sort((a, b) => (a.id < b.id ? -1 : 1));
  return [...out.filter((a) => !a.id.startsWith('F')), ...fields];
}

export async function loadAchievements(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<AchievementView[] | null> {
  try {
    const res = await fetchFn(`${endpoint}/api/profile/achievements`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    return parseAchievements(await res.json().catch(() => null));
  } catch {
    return null;
  }
}
