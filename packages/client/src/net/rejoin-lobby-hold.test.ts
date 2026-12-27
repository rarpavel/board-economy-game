/** Scenario audit r3 g1 H-1, З210: a host away for more than 10 minutes gets back into the waiting room. */
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';
import { lobbyGoneNotice, LOBBY_REJOIN_WINDOW_MS, rejoinWithBackoff } from './rejoin.ts';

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

describe('waiting room held for its whole life', () => {
  it('keeps trying for the 30 minutes the room lives (D86)', () => {
    expect(LOBBY_REJOIN_WINDOW_MS).toBe(30 * 60_000);
  });

  it('a host offline for 11 minutes gets back in', async () => {
    const clock = fakeClock();
    const offline = (): Promise<string> =>
      clock.now() < 11 * 60_000
        ? Promise.reject(new Error('ECONNREFUSED'))
        : Promise.resolve('room');
    expect(await rejoinWithBackoff(offline, () => false, clock, LOBBY_REJOIN_WINDOW_MS)).toBe(
      'room',
    );
  });

  it('a room found gone closed after its 30 minutes, unless the server restarted', () => {
    expect(lobbyGoneNotice(false)).toBe('expired');
    expect(lobbyGoneNotice(true)).toBe('serverRestarted');
    expect(createTranslator('uk')('ui.room.closed')).toMatch(/^Кімната закрилася/);
  });
});
