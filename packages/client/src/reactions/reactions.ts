/**
 * issue 101 quick phrases and emoji (spec §12, D39): ids to text in the receiver's locale, the mute list of this device
 * (decision 3: local, per match, nothing told to the muted player) and which bubbles are up now.
 */
import type { ReactionId, ServerMessage } from '@rollisle/protocol';
import type { IconName } from '../ui/icon/index.ts';

type Reaction = Extract<ServerMessage, { type: 'reaction' }>;

/**
 * issue 101 decision 1: emoji travel as ids; the client draws them with icons of its own set (round-2 audit u1 M7,
 * u5 L1: system emoji looked different on every OS). The id is also the catalogue key of the emoji's name.
 */
export const EMOJI_ICONS = {
  'em.thumbsUp': 'thumbsUp',
  'em.clap': 'clap',
  'em.smile': 'smile',
  'em.wow': 'wow',
  'em.sweat': 'sweat',
  'em.think': 'think',
  'em.party': 'party',
  'em.pray': 'pray',
} as const satisfies Record<EmojiId, IconName>;

export type EmojiId = Extract<ReactionId, `em.${string}`>;
export type PhraseId = Extract<ReactionId, `qp.${string}`>;

export function isEmoji(id: ReactionId): id is EmojiId {
  return id.startsWith('em.');
}

/** The phrase, or the emoji's name, in the receiver's locale. */
export function reactionText(id: ReactionId, t: (key: ReactionId) => string): string {
  return t(id);
}

/** A bubble stays 2.5 s at the sender's avatar (decision 5). */
export const BUBBLE_MS = 2_500;

/**
 * The newest reaction per seat that is still up at `now`. `receivedAt` is this device's clock at arrival (the
 * server's `at` only orders them), muted seats left out.
 */
export function liveBubbles(
  got: readonly { readonly reaction: Reaction; readonly receivedAt: number }[],
  muted: ReadonlySet<number>,
  now: number,
): Map<number, ReactionId> {
  const out = new Map<number, ReactionId>();
  for (const { reaction, receivedAt } of got) {
    if (muted.has(reaction.seat) || now - receivedAt >= BUBBLE_MS) continue;
    out.set(reaction.seat, reaction.id);
  }
  return out;
}

type MuteStorage = Pick<Storage, 'getItem' | 'setItem'>;
const muteKey = (matchId: string): string => `rl.mute.${matchId}`;

export function loadMuted(storage: MuteStorage, matchId: string): Set<number> {
  try {
    const raw: unknown = JSON.parse(storage.getItem(muteKey(matchId)) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x): x is number => Number.isInteger(x)) : []);
  } catch {
    return new Set();
  }
}

export function saveMuted(storage: MuteStorage, matchId: string, muted: ReadonlySet<number>): void {
  try {
    storage.setItem(muteKey(matchId), JSON.stringify([...muted].sort((a, b) => a - b)));
  } catch {
    // Private mode: the mute lasts for this page.
  }
}

type MatchView = {
  readonly status: string;
  readonly seats: readonly { seat: number; status: string }[];
};

/** issue 101 decision 4: seated players and bankrupt spectators send; external spectators (no seat) only watch. */
export function canReact(state: MatchView | null, me: number | null): boolean {
  if (state === null || me === null || state.status === 'rolePick') return false;
  const status = state.seats.find((s) => s.seat === me)?.status;
  return status === 'active' || status === 'bankrupt';
}
