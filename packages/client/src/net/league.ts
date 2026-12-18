/**
 * League API client (issue 115, server PR 300): `GET /api/league?tab=week|all`, the Monday summary card
 * `GET /api/league/summary` and `POST /api/league/summary/seen { week }`. Every answer is checked; anything else
 * reads as «no connection» (null).
 */
export type LeagueTab = 'week' | 'all';

export interface LeagueRow {
  readonly userId: string;
  readonly nick: string;
  readonly place: number;
  readonly me: boolean;
  /** «Тиждень»: points of the best 5 matches; «Весь час»: wins. */
  readonly points: number;
  readonly wins: number;
  readonly matches: number;
}

export interface LeagueView {
  readonly tab: LeagueTab;
  readonly rows: readonly LeagueRow[];
  /** D77: a guest sees only their own row and the call to link a sign-in. */
  readonly linkToCompete: boolean;
  /** «Тиждень»: when the week resets (ms), else null. */
  readonly resetsAt: number | null;
}

export interface SummaryCard {
  readonly week: string;
  /** D202: only the top 3 see their place and points. */
  readonly place: number | null;
  readonly points: number | null;
  readonly matches: number;
}

const count = (v: unknown): number | null =>
  Number.isInteger(v) && (v as number) >= 0 ? (v as number) : null;
const WEEK = /^\d{4}-W\d{2}$/;

export function parseLeague(body: unknown): LeagueView | null {
  const b = (body ?? null) as Record<string, unknown> | null;
  if (b === null || (b['tab'] !== 'week' && b['tab'] !== 'all') || !Array.isArray(b['rows']))
    return null;
  const rows: LeagueRow[] = [];
  for (const r of b['rows'] as unknown[]) {
    const x = (r ?? {}) as Record<string, unknown>;
    const place = count(x['place']);
    const points = count(x['points']);
    const wins = count(x['wins']);
    const matches = count(x['matches']);
    if (
      typeof x['userId'] !== 'string' ||
      typeof x['nick'] !== 'string' ||
      x['nick'].length > 64 ||
      place === null ||
      points === null ||
      wins === null ||
      matches === null
    )
      continue;
    rows.push({
      userId: x['userId'],
      nick: x['nick'],
      place,
      me: x['me'] === true,
      points,
      wins,
      matches,
    });
  }
  const resets = typeof b['resetsAt'] === 'string' ? Date.parse(b['resetsAt']) : NaN;
  return {
    tab: b['tab'],
    rows,
    linkToCompete: b['linkToCompete'] === true,
    resetsAt: Number.isFinite(resets) ? resets : null,
  };
}

export function parseSummary(body: unknown): SummaryCard | null {
  const c = ((body ?? null) as { card?: unknown } | null)?.card;
  if (typeof c !== 'object' || c === null) return null;
  const x = c as Record<string, unknown>;
  const matches = count(x['matches']);
  if (typeof x['week'] !== 'string' || !WEEK.test(x['week']) || matches === null || matches === 0)
    return null;
  const place = x['top3'] === true ? count(x['place']) : null;
  const points = place === null ? null : count(x['points']);
  return { week: x['week'], place: points === null ? null : place, points, matches };
}

/** «До скидання 2 д 4 год» (UX v2 §4.1): whole days and hours left, never negative. */
export function resetsIn(
  resetsAt: number,
  now: number,
): { readonly d: number; readonly h: number } {
  const hours = Math.max(0, Math.floor((resetsAt - now) / 3_600_000));
  return { d: Math.floor(hours / 24), h: hours % 24 };
}

async function get(fetchFn: typeof fetch, url: string, token: string): Promise<unknown> {
  try {
    const res = await fetchFn(url, { headers: { Authorization: `Bearer ${token}` } });
    return res.ok ? await res.json().catch(() => null) : null;
  } catch {
    return null;
  }
}

export async function loadLeague(
  endpoint: string,
  token: string,
  tab: LeagueTab,
  fetchFn: typeof fetch = fetch,
): Promise<LeagueView | null> {
  return parseLeague(await get(fetchFn, `${endpoint}/api/league?tab=${tab}`, token));
}

export async function loadSummary(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<SummaryCard | null> {
  return parseSummary(await get(fetchFn, `${endpoint}/api/league/summary`, token));
}

/** Fire and forget: the card shows once (decision 5). */
export function markSummarySeen(
  endpoint: string,
  token: string,
  week: string,
  fetchFn: typeof fetch = fetch,
): void {
  void fetchFn(`${endpoint}/api/league/summary/seen`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ week }),
  }).catch(() => {});
}
