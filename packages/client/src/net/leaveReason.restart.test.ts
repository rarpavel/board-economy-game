/** Network audit r1 L2: a restart that closed the waiting room has its own notice on the hub. */
import { ROOM_EXPIRED_CLOSE_CODE } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';
import { leaveReason, restartedReason } from './connection.ts';

describe('waiting room closed by a restart', () => {
  it('the expiry close after `serverMoving` reads as serverRestarted; without it, as expiry', () => {
    const closed = leaveReason(ROOM_EXPIRED_CLOSE_CODE);
    expect(restartedReason(closed, true)).toBe('serverRestarted');
    expect(restartedReason(closed, false)).toBe('expired');
    // Any other end keeps its own reason.
    expect(restartedReason('network', true)).toBe('network');
    expect(restartedReason('kicked', true)).toBe('kicked');
    expect(createTranslator('uk')('ui.room.serverRestarted')).toMatch(/^Сервер оновився/);
  });
});
