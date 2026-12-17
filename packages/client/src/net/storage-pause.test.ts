/** Storage pause of a match (#63): banner state in the session, no toast, close 4105 keeps the seat. */
import { MOVED_CLOSE_CODE, type ServerMessage } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { noticeText, rejectionText } from '../match/toasts.ts';
import { leaveReason } from './connection.ts';
import { applyMessage, emptySession } from './session.ts';

type Notice = Extract<ServerMessage, { type: 'notice' }>;
const notice = (n: Notice['notice'], seq = 5): Notice => ({ type: 'notice', seq, notice: n });

describe('storage pause (#63)', () => {
  it('storagePause holds until resumed; a new welcome clears it', () => {
    let s = emptySession('m-1');
    expect(s.storagePaused).toBe(false);
    s = applyMessage(s, notice({ kind: 'storagePause' }));
    expect(s.storagePaused).toBe(true);
    s = applyMessage(s, notice({ kind: 'emergency', sec: 12 }, 6));
    expect(s.storagePaused).toBe(true);
    s = applyMessage(s, notice({ kind: 'resumed' }, 6));
    expect(s.storagePaused).toBe(false);
    s = applyMessage(s, notice({ kind: 'storagePause' }));
    s = applyMessage(s, {
      type: 'welcome',
      protocolVersion: 3,
      matchId: 'm-1',
      seat: 0,
      config: {} as Extract<ServerMessage, { type: 'welcome' }>['config'],
    });
    expect(s.storagePaused).toBe(false);
  });

  it('the pause notices are a banner, not a toast; STORAGE_PAUSED says the same as the banner', () => {
    const t = (k: string): string => k;
    const ctx = { me: 0, state: {} as never, pickedRole: false, cardOption: null } as const;
    expect(noticeText(t as never, { kind: 'storagePause' }, ctx)).toBeNull();
    expect(noticeText(t as never, { kind: 'resumed' }, ctx)).toBeNull();
    expect(rejectionText(t as never, 'STORAGE_PAUSED')).toBe('ui.banner.serverRestore');
  });

  it('a match moved to another server keeps the seat for a rejoin', () => {
    expect(leaveReason(MOVED_CLOSE_CODE)).toBe('network');
  });
});
