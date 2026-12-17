import type { ServerMessage } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { answeredStillThere, applyMessage, emptySession } from './session.ts';

const notice = (kind: 'stillThere' | 'soloPause' | 'resumed'): ServerMessage => ({
  type: 'notice',
  seq: 4,
  notice: { kind },
});

describe('solo pause and «Продовжити?» in the session (#68)', () => {
  it('stillThere asks; an accepted action or the answer clears it', () => {
    let s = applyMessage(emptySession('m'), notice('stillThere'));
    expect(s.stillThere).toBe(true);
    s = applyMessage(s, {
      type: 'accepted',
      clientActionId: '00000000-0000-4000-8000-000000000001',
      seq: 5,
    });
    expect(s.stillThere).toBe(false);
    s = applyMessage(s, notice('stillThere'));
    expect(answeredStillThere(s).stillThere).toBe(false);
  });

  it('soloPause holds until resumed', () => {
    let s = applyMessage(emptySession('m'), notice('stillThere'));
    s = applyMessage(s, notice('soloPause'));
    expect(s.soloPaused).toBe(true);
    // The answer hides the question; the pause is the room's to end.
    expect(answeredStillThere(s).soloPaused).toBe(true);
    s = applyMessage(s, notice('resumed'));
    expect(s).toMatchObject({ soloPaused: false, stillThere: false, storagePaused: false });
  });
});
