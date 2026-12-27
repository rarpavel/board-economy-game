/**
 * Weekly goals (issue 114): `GET /api/goals` and `POST /api/goals/replace { slot }`. The server picks a week's goals
 * when that week is first read (issue 114 decision 3), so the hub reads them on load and again at `resetsAt`.
 */
export interface GoalView {
  readonly slot: number;
  readonly id: string;
  /**
   * The server names the group `together` (packages/server/src/meta/goals.ts, PR 638). `social` is the name it
   * used before; the parser turns it into `together`, and the type keeps it only so older fixtures still compile.
   */
  readonly group: 'game' | 'together' | 'social';
  readonly target: number;
  readonly progress: number;
  readonly done: boolean;
}

export interface GoalsView {
  readonly goals: readonly GoalView[];
  readonly canReplace: boolean;
  /** ISO time of the next Monday 00:00 in the player's zone. */
  readonly resetsAt: string;
  /** XP a completed goal adds (clarity r4 M18, spec §25 З444); absent from an older server. */
  readonly goalXp?: number;
}

const ID = /^W\d{2}$/;

export function parseGoals(body: unknown): GoalsView | null {
  if (typeof body !== 'object' || body === null) return null;
  const { goals, canReplace, resetsAt, goalXp } = body as Record<string, unknown>;
  if (!Array.isArray(goals) || typeof canReplace !== 'boolean') return null;
  if (typeof resetsAt !== 'string' || Number.isNaN(Date.parse(resetsAt))) return null;
  const out: GoalView[] = [];
  for (const g of goals as unknown[]) {
    if (typeof g !== 'object' || g === null) continue;
    const { slot, id, group, target, progress, done } = g as Record<string, unknown>;
    if (typeof id !== 'string' || !ID.test(id)) continue;
    if (group !== 'game' && group !== 'together' && group !== 'social') continue;
    if (!Number.isInteger(slot) || !Number.isInteger(target) || !Number.isInteger(progress))
      continue;
    if (typeof done !== 'boolean') continue;
    out.push({
      slot: slot as number,
      id,
      group: group === 'social' ? 'together' : group,
      target: target as number,
      progress: progress as number,
      done,
    });
  }
  return {
    goals: out,
    canReplace,
    resetsAt,
    ...(Number.isInteger(goalXp) && (goalXp as number) > 0 ? { goalXp: goalXp as number } : {}),
  };
}

async function call(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
): Promise<GoalsView | null> {
  try {
    const res = await fetchFn(url, init);
    if (!res.ok) return null;
    return parseGoals(await res.json().catch(() => null));
  } catch {
    return null;
  }
}

export function loadGoals(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<GoalsView | null> {
  return call(fetchFn, `${endpoint}/api/goals`, { headers: { Authorization: `Bearer ${token}` } });
}

export function replaceGoal(
  endpoint: string,
  token: string,
  slot: number,
  fetchFn: typeof fetch = fetch,
): Promise<GoalsView | null> {
  return call(fetchFn, `${endpoint}/api/goals/replace`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ slot }),
  });
}

/** Longest timer the browser keeps (2^31 − 1 ms); a later reset is read on the next hub load. */
const MAX_DELAY_MS = 2_147_483_647;

/** Delay until the week turns, or null when it is already past or too far for one timer. */
export function resetDelay(resetsAt: string, now: number): number | null {
  const ms = Date.parse(resetsAt) - now;
  return ms > 0 && ms <= MAX_DELAY_MS ? ms : null;
}
