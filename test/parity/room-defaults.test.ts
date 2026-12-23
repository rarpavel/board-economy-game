// Tech-lead audit r1 L2: «Як грати» names the room's debt timer and the turn after «Запас» as numbers. The server
// owns them; this keeps the client's copies equal, so a changed default cannot leave the rules page saying another.
import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../../packages/bots/src/sim/match.ts';
import { POST_ZAPAS_MS } from '../../packages/server/src/timers.ts';
import {
  ROOM_DEBT_SEC,
  ROOM_POST_SPARE_TURN_SEC,
} from '../../packages/client/src/glossary/roomDefaults.ts';

describe('room defaults named in «Як грати» (tech-lead audit r1 L2)', () => {
  it('debt timer', () => {
    expect(ROOM_DEBT_SEC).toBe(defaultSettings(40).debtTimerSec);
  });
  it('turn after «Запас»', () => {
    expect(ROOM_POST_SPARE_TURN_SEC * 1000).toBe(POST_ZAPAS_MS);
  });
});
