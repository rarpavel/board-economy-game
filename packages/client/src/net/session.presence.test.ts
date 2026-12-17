import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { applyMessage, emptySession } from './session.ts';

type Presence = Extract<ServerMessage, { type: 'presence' }>;

const presence = (seq: number, control: 'human' | 'substitute'): Presence => ({
  type: 'presence',
  seq,
  seats: [
    { seat: 0, control: 'human', connected: true },
    { seat: 1, control, connected: control === 'human' },
    { seat: 2, control: 'bot', connected: true },
  ],
});

describe('session presence (#67)', () => {
  it('keeps the newest presence; a change at the same seq replaces it, an older one does not', () => {
    let s = applyMessage(emptySession('m-1'), presence(5, 'human'));
    expect(s.presence?.seats[1]?.control).toBe('human');
    s = applyMessage(s, presence(5, 'substitute'));
    expect(s.presence?.seats[1]).toEqual({ seat: 1, control: 'substitute', connected: false });
    s = applyMessage(s, presence(4, 'human'));
    expect(s.presence?.seats[1]?.control).toBe('substitute');
  });
});
