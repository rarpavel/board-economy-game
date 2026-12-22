import type { ServerMessage } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { applyMessage, emptySession } from './session.ts';

const MATCH = '00000000-0000-4000-8000-000000000001';

const welcome = (config: unknown, matchId = MATCH): ServerMessage =>
  ({ type: 'welcome', protocolVersion: 1, matchId, seat: 1, config }) as ServerMessage;

describe('welcome after a reconnect in place (network audit r1 H1)', () => {
  it('keeps the held config object when the content is the same', () => {
    const first = { board: [1, 2, 3], prices: { a: 1 } };
    let s = applyMessage(emptySession(MATCH), welcome(first));
    const held = s.welcome;
    s = applyMessage(s, welcome({ board: [1, 2, 3], prices: { a: 1 } }));
    // A new welcome (its full state resets the board queue), the same config (the board is not rebuilt).
    expect(s.welcome).not.toBe(held);
    expect(s.welcome?.config).toBe(first);
  });

  it('takes a config with other content', () => {
    let s = applyMessage(emptySession(MATCH), welcome({ board: [1] }));
    const next = { board: [2] };
    s = applyMessage(s, welcome(next));
    expect(s.welcome?.config).toBe(next);
  });
});
