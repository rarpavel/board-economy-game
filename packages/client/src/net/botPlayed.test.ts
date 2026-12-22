import type { ServerMessage } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { applyMessage, emptySession } from './session.ts';

const MATCH = '00000000-0000-4000-8000-000000000001';

describe('botPlayed notice (scenario audit group 3 H1)', () => {
  it('is kept for the match screen', () => {
    const msg: ServerMessage = { type: 'notice', seq: 7, notice: { kind: 'botPlayed', turns: 2 } };
    const s = applyMessage(emptySession(MATCH), msg);
    expect(s.botPlayed).toBe(msg);
    expect(s.lastNotice).toBe(msg);
  });
});
