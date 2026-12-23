import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { applyMessage, emptySession } from './session.ts';

type History = Extract<ServerMessage, { type: 'history' }>;

const history = (seq: number): History => ({
  type: 'history',
  seq,
  events: [
    { type: 'ROUND_STARTED', payload: { round: 2 } } as unknown as History['events'][number],
  ],
});

describe('session history (scenario audit r1 group 3 M1)', () => {
  it('keeps the room history of a (re)join; nothing before it', () => {
    let s = emptySession('m-1');
    expect(s.history).toBeNull();
    s = applyMessage(s, history(7));
    expect(s.history?.seq).toBe(7);
    expect(s.history?.events).toHaveLength(1);
    s = applyMessage(s, history(9));
    expect(s.history?.seq).toBe(9);
  });
});
