/** Scenario audit r1 C-1: the waiting room's rejoin keeps trying as long as the server holds the seat. */
import { describe, expect, it } from 'vitest';
import { LOBBY_REJOIN_WINDOW_MS, rejoinWithBackoff, REJOIN_WINDOW_MS } from './rejoin.ts';

function fakeClock() {
  let t = 0;
  return {
    now: () => t,
    sleep: (ms: number) => {
      t += ms;
      return Promise.resolve();
    },
  };
}

describe('waiting room rejoin window', () => {
  it('is 30 minutes, the room whole life (З210), longer than the match restore', () => {
    expect(LOBBY_REJOIN_WINDOW_MS).toBe(30 * 60_000);
    expect(LOBBY_REJOIN_WINDOW_MS).toBeGreaterThan(REJOIN_WINDOW_MS);
  });

  it('a device offline for 5 minutes gets back in with the lobby window, not with the match one', async () => {
    const offlineFor = (clock: { now(): number }) => (): Promise<string> =>
      clock.now() < 5 * 60_000
        ? Promise.reject(new Error('ECONNREFUSED'))
        : Promise.resolve('room');
    const match = fakeClock();
    expect(await rejoinWithBackoff(offlineFor(match), () => false, match)).toBeNull();
    const lobby = fakeClock();
    expect(
      await rejoinWithBackoff(offlineFor(lobby), () => false, lobby, LOBBY_REJOIN_WINDOW_MS),
    ).toBe('room');
  });
});
