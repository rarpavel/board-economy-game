/**
 * Weekly goals (issue 114): `GET /api/goals` and `POST /api/goals/replace { slot }`. The server picks a week's goals
 * when that week is first read (issue 114 decision 3), so the hub reads them on load and again at `resetsAt`.
 */
export interface GoalView {
  readonly slot: number;
  readonly id: string;
  readonly group: 'game' | 'social';
  readonly target: number;
  readonly progress: number;
  readonly done: boolean;
}

export interface GoalsView {
  readonly goals: readonly GoalView[];
  readonly canReplace: boolean;
  /** ISO time of the next Monday 00:00 in the player's zone. */
  readonly resetsAt: string;
}

const ID = /^W\d{2}$/;

export function parseGoals(body: unknown): GoalsView | null {
  if (typeof body !== 'object' || body === null) return null;
  const { goals, canReplace, resetsAt } = body as Record<string, unknown>;
  if (!Array.isArray(goals) || typeof canReplace !== 'boolean') return null;
  if (typeof resetsAt !== 'string' || Number.isNaN(Date.parse(resetsAt))) return null;
  const out: GoalView[] = [];
  for (const g of goals as unknown[]) {
    if (typeof g !== 'object' || g === null) continue;
    const { slot, id, group, target, progress, done } = g as Record<string, unknown>;
    if (typeof id !== 'string' || !ID.test(id)) continue;
    if (group !== 'game' && group !== 'social') continue;
    if (!Number.isInteger(slot) || !Number.isInteger(target) || !Number.isInteger(progress))
      continue;
    if (typeof done !== 'boolean') continue;
    out.push({
      slot: slot as number,
      id,
      group,
      target: target as number,
      progress: progress as number,
      done,
    });
  }
  return { goals: out, canReplace, resetsAt };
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
