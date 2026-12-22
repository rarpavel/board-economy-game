/** Nicks cannot pass for the game, the studio or its staff (code audit R1 L4). */
import { describe, expect, it } from 'vitest';
import { checkNick } from './nick-edit.ts';

describe('reserved nicks', () => {
  it('our names are refused anywhere in the nick, look-alike letters included', () => {
    for (const nick of [
      'Rollisle',
      'rollisle 2',
      'Rоllislе',
      'R-o-l-l-i-s-l-e',
      'TheRollisleTeam',
      'Ralevio',
    ])
      expect(checkNick(nick)).toEqual({ ok: false, error: 'denied' });
  });

  it('staff roles are refused as the whole nick, digits aside', () => {
    for (const nick of [
      'Admin',
      'admin 1',
      'Support',
      'Moderator',
      'Підтримка',
      'Адмін',
      'Модератор 7',
    ])
      expect(checkNick(nick)).toEqual({ ok: false, error: 'denied' });
  });

  it('words that only contain a role stay allowed', () => {
    for (const nick of ['Badminton', 'Модна Оля', 'Supporter', 'Admiral'])
      expect(checkNick(nick).ok).toBe(true);
  });
});
