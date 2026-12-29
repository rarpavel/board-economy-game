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
  const list = (body as { achievements?: unknown } | null)?.achievements;
  if (!Array.isArray(list)) return null;
  const out: AchievementView[] = [];
  for (const a of list as unknown[]) {
    if (typeof a !== 'object' || a === null) continue;
    const { id, count, target, unlockedAt, left } = a as Record<string, unknown>;
    if (typeof id !== 'string' || !ID.test(id)) continue;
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
  return out;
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
