/**
 * Spec §25 З640: how a finished match went (server `GET /api/profile/matches/{id}/story` → `{ story }`): capital by
 * rounds, the largest rents and the best group of every seat. The server counts a match a few seconds after it ends,
 * so the results ask again a few times; an older server or one without a database never answers, and nothing shows.
 */
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';

export interface StoryRent {
  readonly round: number;
  readonly cell: number;
  readonly amount: number;
  /** Who paid it or who got it. */
  readonly other: number;
}

export type StoryGroupId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

export interface StorySeat {
  readonly seat: number;
  readonly place: number;
  readonly exit: string;
  /** At the start (index 0) and at the end of each round. */
  readonly capital: readonly number[];
  readonly rentGot: StoryRent | null;
  readonly rentPaid: StoryRent | null;
  readonly group: {
    readonly group: StoryGroupId;
    readonly round: number;
    readonly rent: number;
  } | null;
  readonly outRound: number | null;
}

export interface Story {
  readonly seats: readonly StorySeat[];
}

type Raw = Record<string, unknown>;
const isInt = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;
const isRaw = (x: unknown): x is Raw => typeof x === 'object' && x !== null;

function rent(x: unknown): StoryRent | null {
  if (!isRaw(x)) return null;
  const { round, cell, amount, other } = x;
  return isInt(round) && isInt(cell) && isInt(amount) && isInt(other)
    ? { round, cell, amount, other }
    : null;
}

function group(x: unknown): StorySeat['group'] {
  if (!isRaw(x) || typeof x['group'] !== 'string' || !/^[A-F]$/.test(x['group'])) return null;
  const { round, rent: sum } = x;
  return isInt(round) && isInt(sum)
    ? { group: x['group'] as StoryGroupId, round, rent: sum }
    : null;
}

/** Null for anything a chart cannot be drawn from. */
export function parseStory(body: unknown): Story | null {
  const list = isRaw(body) && isRaw(body['story']) ? body['story']['seats'] : null;
  if (!Array.isArray(list) || list.length < 2) return null;
  const seats: StorySeat[] = [];
  for (const raw of list as unknown[]) {
    if (!isRaw(raw)) return null;
    const { seat, place, exit, capital, outRound } = raw;
    if (!isInt(seat) || !isInt(place) || typeof exit !== 'string') return null;
    if (!Array.isArray(capital) || capital.length < 2 || !capital.every(isInt)) return null;
    seats.push({
      seat,
      place,
      exit,
      capital,
      rentGot: rent(raw['rentGot']),
      rentPaid: rent(raw['rentPaid']),
      group: group(raw['group']),
      outRound: isInt(outRound) ? outRound : null,
    });
  }
  return seats.every((s) => s.capital.length === seats[0]?.capital.length) ? { seats } : null;
}

export async function loadStory(
  matchId: string,
  fetchFn: typeof fetch = fetch,
): Promise<Story | null> {
  const token = await TOKENS.get();
  if (token === null) return null;
  try {
    const res = await fetchFn(
      `${ENDPOINT}/api/profile/matches/${encodeURIComponent(matchId)}/story`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    return res.ok ? parseStory(await res.json().catch(() => null)) : null;
  } catch {
    return null;
  }
}
