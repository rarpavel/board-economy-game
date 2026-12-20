/**
 * Level and XP of «Профіль» (UI redesign S9, server `GET /api/profile/progress` → `{ level, stars, xpTotal, xp, next }`).
 * `xp` is earned inside the current level, `next` is that level's cost, null at level 30. The server owns the numbers.
 */
export interface ProgressView {
  readonly level: number;
  readonly stars: number;
  readonly xp: number;
  readonly next: number | null;
}

const count = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

export function parseProgress(body: unknown): ProgressView | null {
  if (typeof body !== 'object' || body === null) return null;
  const { level, stars, xp, next } = body as Record<string, unknown>;
  if (!count(level) || level < 1 || !count(stars) || !count(xp)) return null;
  if (next !== null && !(count(next) && next > 0)) return null;
  return { level, stars, xp, next };
}

async function fetchProgress(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch,
): Promise<unknown> {
  try {
    const res = await fetchFn(`${endpoint}/api/profile/progress`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  }
}

/** Null when there is no answer (no connection, or no database behind the server). */
export async function loadProgress(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<ProgressView | null> {
  return parseProgress(await fetchProgress(endpoint, token, fetchFn));
}

/** The view with the player's running XP total, so results can show what a finished match gave (UI redesign S6). */
export interface ProgressTotal {
  readonly view: ProgressView;
  readonly xpTotal: number;
}

export async function loadProgressTotal(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<ProgressTotal | null> {
  const body = await fetchProgress(endpoint, token, fetchFn);
  const view = parseProgress(body);
  const xpTotal = (body as { xpTotal?: unknown } | null)?.xpTotal;
  return view === null || !count(xpTotal) ? null : { view, xpTotal };
}
