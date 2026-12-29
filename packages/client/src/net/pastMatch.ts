/**
 * Spec §25 З750: one finished match of the player for «Останні партії» (server `GET /api/profile/matches/{id}` →
 * `{ match }`): who took which place, the match's field, and its story (З640) when the server has one.
 */
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import type { SeatSlots } from '../match/seatColours.ts';
import { parseStory, type Story } from './story.ts';

export interface PastSeat {
  readonly seat: number;
  readonly place: number;
  readonly who: 'you' | 'player' | 'bot';
  /** As the match showed it; null = no name to show («Гравець N»). */
  readonly nick: string | null;
}

export interface PastMatch {
  /** Room skin id (`skin.ua`). */
  readonly skin: string;
  /** By place. */
  readonly seats: readonly PastSeat[];
  readonly story: Story | null;
  /** З751: the people's waiting-room slots, their colours in the match (`seatColours`); none = colours by seat. */
  readonly slots?: SeatSlots;
  /** З790: whether it can be watched again, else why not; null = the server does not say (an older one). */
  readonly replay: 'ready' | 'gone' | 'rules' | null;
}

const WHO = ['you', 'player', 'bot'] as const;
const REPLAY = ['ready', 'gone', 'rules'] as const;

function parseSlots(list: unknown): SeatSlots {
  if (!Array.isArray(list)) return [];
  return (list as unknown[]).flatMap((raw) => {
    const { seat, slot } = (raw ?? {}) as Record<string, unknown>;
    return isColourIndex(seat) && isColourIndex(slot) ? [{ seat, slot }] : [];
  });
}

/** A seat and a slot are both 0–4: five players, five colours. */
const isColourIndex = (x: unknown): x is number =>
  Number.isInteger(x) && (x as number) >= 0 && (x as number) < 5;

export function parsePastMatch(body: unknown): PastMatch | null {
  const match = ((body ?? null) as { match?: unknown } | null)?.match;
  if (typeof match !== 'object' || match === null) return null;
  const { skin, seats: list, slots, replay } = match as Record<string, unknown>;
  if (typeof skin !== 'string' || !Array.isArray(list)) return null;
  const seats: PastSeat[] = [];
  for (const raw of list as unknown[]) {
    if (typeof raw !== 'object' || raw === null) return null;
    const { seat, place, who, nick } = raw as Record<string, unknown>;
    const known = WHO.find((w) => w === who);
    if (!Number.isInteger(seat) || !Number.isInteger(place) || known === undefined) return null;
    seats.push({
      seat: seat as number,
      place: place as number,
      who: known,
      nick: typeof nick === 'string' ? nick : null,
    });
  }
  return seats.some((s) => s.who === 'you')
    ? {
        skin,
        seats,
        story: parseStory(match),
        slots: parseSlots(slots),
        replay: REPLAY.find((r) => r === replay) ?? null,
      }
    : null;
}

/** Null when there is no answer (no connection, or a match that is not the player's). */
export async function loadPastMatch(
  matchId: string,
  fetchFn: typeof fetch = fetch,
): Promise<PastMatch | null> {
  const token = await TOKENS.get();
  if (token === null) return null;
  try {
    const res = await fetchFn(`${ENDPOINT}/api/profile/matches/${encodeURIComponent(matchId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.ok ? parsePastMatch(await res.json().catch(() => null)) : null;
  } catch {
    return null;
  }
}
