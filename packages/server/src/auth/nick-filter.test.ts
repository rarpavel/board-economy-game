/**
 * Safety audit r1 H1 (D312): the typed-nick filter. Digits for letters and stretched letters do not get around it,
 * staff roles and the game's own placeholders are refused as any word, contacts and phone numbers are refused, and
 * short entries match only as a whole word, so place and family names pass.
 */
import { describe, expect, it } from 'vitest';
import { checkNick } from './nick-edit.ts';

const denied = (nick: string): void => {
  expect(checkNick(nick), nick).toEqual({ ok: false, error: 'denied' });
};
const allowed = (nick: string): void => {
  expect(checkNick(nick).ok, nick).toBe(true);
};

describe('D312: spelling tricks', () => {
  it('digits for letters and doubled letters are read as the word', () => {
    for (const nick of ['fuuuck', 'c0ck', 'sh1t', 'b1tch', 'хуууй', 'Hitl3r', 'n4zi', 'p0rn'])
      denied(nick);
  });
  it('slurs, self-harm and threats are refused', () => {
    for (const nick of ['Хохол', 'Kike', 'kill yourself', 'Вбий себе', 'Повісься', 'Убью тебя'])
      denied(nick);
  });
});

describe('D312: staff, the game and its placeholders', () => {
  it('a staff role anywhere in the nick is refused', () => {
    for (const nick of [
      'Admin Team',
      'Адміністрація',
      'Модератор гри',
      'Support Team',
      'Служба підтримки',
      'System',
      'Бот',
      'Бот 3',
      'Official Bot',
    ])
      denied(nick);
  });
  it('our name with digits or i for l is refused', () => {
    for (const nick of ['R0llisle', 'RoIIisle', 'Rollis1e', 'Ralev10']) denied(nick);
  });
  it('the names the game shows for hidden players are refused as the whole nick', () => {
    for (const nick of ['Гравець 2', 'Player 1', 'Гість']) denied(nick);
  });
});

describe('D312: contacts', () => {
  it('messenger handles, names and phone numbers are refused', () => {
    for (const nick of [
      'tg lisa',
      'insta kit',
      'Telegram Kit',
      'пиши в тг',
      '0671234567',
      '067 123 45 67',
      'Viber Оля',
      'школярка 14',
    ])
      denied(nick);
  });
});

describe('D312: no false positives on names', () => {
  it('place and family names that contain a short entry pass', () => {
    for (const nick of [
      'Жидачів',
      'Сукач',
      'Peacock',
      'Dickens',
      'Рубля',
      'Бляшанка',
      'Essex',
      'Grape',
      'Instant',
      'Badminton',
      'Supporter',
      'Admiral',
      'Модна Оля',
      'Козак 2024',
      'Robot Kit',
    ])
      allowed(nick);
  });
});
