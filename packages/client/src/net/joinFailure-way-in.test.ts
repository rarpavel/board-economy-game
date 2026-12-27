/** Scenario audit r3 g1 M-3, M-4 (З211): refusals that say how to get in after all. */
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';
import { joinFailure } from './connection.ts';

describe('join refusals with a way in', () => {
  it('a full room the host can grow asks for a seat', () => {
    expect(joinFailure({ code: 403, message: 'room is full, host can add a seat' })).toBe(
      'roomFullAsk',
    );
    expect(joinFailure({ code: 403, message: 'room is full' })).toBe('roomFull');
  });

  it('a started match with no bot seat to take points at the rematch', () => {
    expect(joinFailure({ code: 409, message: 'match started, rematch only' })).toBe(
      'matchStartedRematch',
    );
    expect(joinFailure({ code: 409, message: 'match started' })).toBe('matchStarted');
  });

  it('both lines exist in UK and EN', () => {
    expect(createTranslator('uk')('ui.room.fullAsk')).toBe(
      "Попроси хоста додати місце: їх може бути до п'яти",
    );
    expect(createTranslator('en')('ui.room.startedRematch')).toMatch(/rematch$/);
  });
});
