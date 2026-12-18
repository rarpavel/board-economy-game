/** #101 «Швидкі фрази»: additive messages, ids only, no free text. */
import { describe, expect, it } from 'vitest';
import {
  EMOJI_IDS,
  QUICK_PHRASE_IDS,
  REACT_MESSAGE,
  REACTION_INTERVAL_MS,
  ReactCommand,
  ReactionId,
} from './reactions.ts';
import { ServerMessage } from './server.ts';

describe('reactions', () => {
  it('ids: 12 phrases from texts-v1 §4.11 and 8 emoji', () => {
    expect(QUICK_PHRASE_IDS).toHaveLength(12);
    expect(EMOJI_IDS).toHaveLength(8);
    expect(ReactionId.options).toHaveLength(20);
    // texts-v1 §4.11 table, in its order.
    expect(QUICK_PHRASE_IDS).toEqual([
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
    ]);
  });

  it('client: react with a listed id only, no text', () => {
    expect(REACT_MESSAGE).toBe('react');
    expect(REACTION_INTERVAL_MS).toBe(2_000);
    for (const id of ReactionId.options) {
      expect(ReactCommand.parse({ type: 'react', id })).toEqual({ type: 'react', id });
    }
    expect(ReactCommand.safeParse({ type: 'react', id: 'qp.custom' }).success).toBe(false);
    expect(ReactCommand.safeParse({ type: 'react', id: 'Привіт!' }).success).toBe(false);
    expect(ReactCommand.safeParse({ type: 'react', id: 'qp.hi', text: 'hi' }).success).toBe(false);
    expect(ReactCommand.safeParse({ type: 'react', id: 'qp.hi', seat: 0 }).success).toBe(false);
    expect(ReactCommand.safeParse({ type: 'react' }).success).toBe(false);
  });

  it('server: reaction broadcast with seat, id and time', () => {
    const m = { type: 'reaction', seat: 2, id: 'em.party', at: 1_797_551_386_000 };
    expect(ServerMessage.parse(m)).toEqual(m);
    expect(ServerMessage.safeParse({ ...m, id: 'hello' }).success).toBe(false);
    expect(ServerMessage.safeParse({ ...m, seat: 9 }).success).toBe(false);
    expect(ServerMessage.safeParse({ ...m, at: -1 }).success).toBe(false);
    expect(ServerMessage.safeParse({ ...m, text: 'hi' }).success).toBe(false);
  });
});
