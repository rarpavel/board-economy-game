/** Network audit r2 N11: a rejoin keeps the match screen's session, so the screen (and an open trade draft) stays. */
import type { ServerMessage } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { applyMessage, emptySession, phaseOf, rejoinedSession } from './session.ts';

const MATCH = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const welcome = (matchId = MATCH): ServerMessage =>
  ({
    type: 'welcome',
    protocolVersion: 1,
    matchId,
    seat: 1,
    config: { board: [1] },
  }) as unknown as ServerMessage;

describe('rejoinedSession', () => {
  it('a rejoin whose welcome comes after the join is still a match, not «connecting»', () => {
    const held = applyMessage(emptySession(MATCH), welcome());
    // The join resolved before any message of the new room arrived.
    const s = rejoinedSession(held, MATCH, []);
    expect(phaseOf(s)).toBe('match');
    // Its welcome then lands on the same session, as after the SDK's own reconnect.
    const next = applyMessage(s, welcome());
    expect(next.welcome).not.toBe(held.welcome);
    expect(next.welcome?.config).toBe(held.welcome?.config);
  });

  it('messages that came before the join resolved are applied', () => {
    const held = applyMessage(emptySession(MATCH), welcome());
    const s = rejoinedSession(held, MATCH, [welcome()]);
    expect(s.welcome).not.toBe(held.welcome);
  });

  it('another room or no held session starts from an empty one', () => {
    const held = applyMessage(emptySession(MATCH), welcome());
    expect(phaseOf(rejoinedSession(held, OTHER, []))).toBe('connecting');
    expect(phaseOf(rejoinedSession(null, MATCH, []))).toBe('connecting');
  });

  it('after a restart the room may be back at an earlier seq: its presence and timers are not dropped as old', () => {
    const held = {
      ...applyMessage(emptySession(MATCH), welcome()),
      presence: { type: 'presence', seq: 90 },
      timers: { type: 'timers', seq: 90 },
    } as unknown as ReturnType<typeof emptySession>;
    const s = rejoinedSession(held, MATCH, []);
    expect(s.presence).toBeNull();
    expect(s.timers).toBeNull();
    expect(phaseOf(s)).toBe('match');
  });
});
