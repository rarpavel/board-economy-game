/**
 * Spec §25 З790: a past match by turns (server `GET /api/profile/matches/{id}/replay`): what the player's seat saw,
 * in the live match's own shapes, or why it cannot be shown.
 */
import { ProjectedState, RulesetConfig, type WireEvent } from '@rollisle/protocol';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import type { Config, State } from '../board/model.ts';

export interface ReplayFrame {
  readonly batches: readonly { readonly seq: number; readonly events: readonly WireEvent[] }[];
  /** After the frame's last action. */
  readonly state: State;
}

/** The first frame is the start before the first turn, the last one the end; every other one is a turn. */
export interface Replay {
  readonly seat: number;
  readonly config: Config;
  readonly frames: readonly ReplayFrame[];
  /** З970: seqs of the player's own moves; an older server does not say, and then there is no advice. */
  readonly own?: readonly number[];
}

/** `gone`: past the 30 days; `rules`: the game's rules changed since; `failed`: no answer. */
export type NoReplay = 'gone' | 'rules' | 'failed';

type Raw = Record<string, unknown>;
const isRaw = (x: unknown): x is Raw => typeof x === 'object' && x !== null;

function parseFrame(raw: unknown): ReplayFrame | null {
  if (!isRaw(raw) || !Array.isArray(raw['batches'])) return null;
  const state = ProjectedState.safeParse(raw['state']);
  const batches = raw['batches'] as unknown[];
  const known = batches.every(
    (b) => isRaw(b) && Number.isInteger(b['seq']) && Array.isArray(b['events']),
  );
  // Each event is checked where it plays (EventQueue.push), as in a live match.
  return state.success && known
    ? { state: state.data, batches: batches as ReplayFrame['batches'] }
    : null;
}

export function parseReplay(body: unknown): Replay | NoReplay {
  if (!isRaw(body)) return 'failed';
  const why = body['unavailable'];
  if (why === 'gone' || why === 'rules') return why;
  const replay = body['replay'];
  if (!isRaw(replay) || !Array.isArray(replay['frames'])) return 'failed';
  const config = RulesetConfig.safeParse(replay['config']);
  const seat = replay['seat'];
  const own = Array.isArray(replay['own']) ? (replay['own'] as unknown[]) : [];
  const frames: ReplayFrame[] = [];
  for (const raw of replay['frames'] as unknown[]) {
    const frame = parseFrame(raw);
    if (frame === null) return 'failed';
    frames.push(frame);
  }
  return config.success && typeof seat === 'number' && frames.length > 1
    ? { seat, config: config.data, frames, own: own.filter((x) => typeof x === 'number') }
    : 'failed';
}

export async function loadReplay(
  matchId: string,
  fetchFn: typeof fetch = fetch,
): Promise<Replay | NoReplay> {
  const token = await TOKENS.get();
  if (token === null) return 'failed';
  try {
    const res = await fetchFn(
      `${ENDPOINT}/api/profile/matches/${encodeURIComponent(matchId)}/replay`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    return res.ok ? parseReplay(await res.json().catch(() => null)) : 'failed';
  } catch {
    return 'failed';
  }
}
