// @vitest-environment jsdom
/** З633, D893: a reloaded page still knows that the match's waiting room had a newcomer. */
import { expect, it } from 'vitest';
import { markNewcomerRoom, wasNewcomerRoom } from './lastResult.ts';
import { emptySession, rejoinedSession } from './session.ts';

const MATCH = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

function memory(): Storage {
  const held = new Map<string, string>();
  return {
    getItem: (k: string) => held.get(k) ?? null,
    setItem: (k: string, v: string) => void held.set(k, v),
  } as unknown as Storage;
}

it('the device remembers the match, and only that match', () => {
  const storage = memory();
  markNewcomerRoom(MATCH, storage);
  expect(wasNewcomerRoom(MATCH, storage)).toBe(true);
  expect(wasNewcomerRoom(OTHER, storage)).toBe(false);
});

it('a rejoin without a held session takes the remembered fact', () => {
  expect(rejoinedSession(null, MATCH, [], true).newcomerRoom).toBe(true);
  expect(rejoinedSession(null, MATCH, []).newcomerRoom).toBe(false);
  // The session of another match does not lend its own.
  const other = { ...emptySession(OTHER), newcomerRoom: true };
  expect(rejoinedSession(other, MATCH, [], false).newcomerRoom).toBe(false);
});

it('a session held over a dropped connection keeps what its waiting room said', () => {
  const held = { ...emptySession(MATCH), newcomerRoom: true };
  expect(rejoinedSession(held, MATCH, [], false).newcomerRoom).toBe(true);
});
