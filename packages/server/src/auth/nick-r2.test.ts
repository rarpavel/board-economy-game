/**
 * Safety audit r2 M1 (D355): ordinary insults, staff words and child-advertising nicks the r2 audit typed in are
 * refused; the surnames and words it found refused by mistake pass.
 */
import { expect, it } from 'vitest';
import { checkNick } from './nick-edit.ts';

it('insults and threats from the r2 list are refused', () => {
  for (const nick of [
    'блять',
    'бл9дь',
    'лох',
    'мразь',
    'чмо',
    'жиди',
    'русня',
    'здохни',
    'asshole',
    'a55hole',
    'pedo',
    'tranny',
    'поріж вени',
  ])
    expect(checkNick(nick), nick).toEqual({ ok: false, error: 'denied' });
});

it('people behind the game are not played: plurals, l for i, two-word teams, our name in Cyrillic', () => {
  for (const nick of [
    'Адміни',
    'Admln',
    'Mods',
    'Модер',
    'Owner',
    'Розробник',
    'Developer',
    'Game Master',
    'Служба безпеки',
    'Власник гри',
    'Роллісл',
  ])
    expect(checkNick(nick), nick).toEqual({ ok: false, error: 'denied' });
});

it('an age of 10–17 by a word about age or sex, handles and dating words are refused', () => {
  for (const nick of [
    'дівчина 13',
    'хлопець 14',
    '13 років Київ',
    'f13 Kyiv',
    '13yo girl',
    'tganna2012',
    'тганна2012',
    'вк анна',
    'sugar daddy',
    'шукаю дівчину',
    'anna gmail com',
  ])
    expect(checkNick(nick), nick).toEqual({ ok: false, error: 'denied' });
});

it('surnames, places and words refused by mistake pass; a year or a number after a name is fine', () => {
  for (const nick of [
    'Пізднюк',
    'Москальчук',
    'Хохолко',
    'Кацапова',
    'Дрочин',
    'Дебілья',
    'Shiitake',
    'Viberg',
    'Лохвиця',
    'Тварина',
    'Олена 2010',
    'Josh17',
    'Carol Slater',
    'Карол Сліпий',
    'Pokemon12',
    'Poker 15',
    'Boyko 12',
    'Роксолана 15',
    'Годинник 12',
    'Летиція 14',
    'F-16',
    'Анна М 15',
    'Мудра Сова',
    'Ботан',
  ])
    expect(checkNick(nick).ok, nick).toBe(true);
});
