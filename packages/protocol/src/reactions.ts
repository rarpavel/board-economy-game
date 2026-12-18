/**
 * #101 «Швидкі фрази» (spec §12, D39): quick phrases and emoji as ids only, no free text. The receiver's client maps
 * `qp.*` to texts-v1 §4.11 in its own locale and `em.*` to a glyph. Not journaled and not stored.
 */
import { z } from 'zod';

/** texts-v1 §4.11, the same 12 for every skin. */
export const QUICK_PHRASE_IDS = [
  'qp.hi',
  'qp.gg',
  'qp.nice',
  'qp.wow',
  'qp.thanks',
  'qp.sorry',
  'qp.think',
  'qp.deal',
  'qp.no',
  'qp.luck',
  'qp.rematch',
  'qp.brb',
] as const;

/** #101 decision 1: 👍 👏 😄 😮 😅 🤔 🎉 🙏, in this order. */
export const EMOJI_IDS = [
  'em.thumbsUp',
  'em.clap',
  'em.smile',
  'em.wow',
  'em.sweat',
  'em.think',
  'em.party',
  'em.pray',
] as const;

export const ReactionId = z.enum([...QUICK_PHRASE_IDS, ...EMOJI_IDS]);
export type ReactionId = z.infer<typeof ReactionId>;

/** Colyseus message type of a reaction from a member (#101 decision 1). */
export const REACT_MESSAGE = 'react';

/**
 * A reaction from a seated human or a bankrupt spectator of the match (#101 decision 4). The room accepts one per
 * member per 2 s and drops the rest silently, with no answer (decision 2); external spectators and bots cannot send.
 */
export const ReactCommand = z.strictObject({ type: z.literal('react'), id: ReactionId });
export type ReactCommand = z.infer<typeof ReactCommand>;

/** Minimum time between two accepted reactions of one member (#101 decision 2). */
export const REACTION_INTERVAL_MS = 2_000;
