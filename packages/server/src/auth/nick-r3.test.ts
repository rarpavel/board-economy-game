/** Safety audit r3 L2 (D434): words the round-2 filter still let through, and names it must keep allowing. */
import { describe, expect, it } from 'vitest';
import { checkNick } from './nick-edit.ts';

const denied = (n: string): boolean => !checkNick(n).ok;

describe('nick filter, round 3', () => {
  it.each([
    'Мінет',
    'зґвалтую',
    'убей себя',
    'Ідіот',
    'idiot',
    'Техпідтримка',
    'Модерація',
    'AdminBot',
    'Р о л л і с л',
    'дай номер',
    'скинь номер',
  ])('refuses «%s»', (n) => {
    expect(denied(n)).toBe(true);
  });

  it.each([
    'Robot',
    'Botanik',
    'Анна',
    'Олена 2010',
    'Snapdragon',
    'Р о м а',
    'Heidi Otto',
    'Арміне Тер',
    'Хомін Етер',
  ])('allows «%s»', (n) => {
    expect(denied(n)).toBe(false);
  });
});
