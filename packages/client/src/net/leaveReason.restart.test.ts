/** Network audit r1 L2: a restart that closed the waiting room has its own notice on the hub. */
import { ROOM_RESTART_CLOSE_CODE } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';
import { leaveReason } from './connection.ts';

describe('waiting room closed by a restart', () => {
  it('reads as serverRestarted, not a drop to rejoin', () => {
    expect(leaveReason(ROOM_RESTART_CLOSE_CODE)).toBe('serverRestarted');
    expect(createTranslator('uk')('ui.room.serverRestarted')).toMatch(/^Сервер оновився/);
  });
});
