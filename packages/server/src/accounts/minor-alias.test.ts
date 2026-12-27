/** Safety audit r3 M2 (D431): a 13–17 player's alias looks like any generated nick and does not follow them. */
import { describe, expect, it } from 'vitest';
import { NICK_NOUNS_EN, NICK_NOUNS_UK } from '../auth/nick-nouns.ts';
import { aliasLocale, minorAlias } from './minor-alias.ts';

const TEEN = '6c3a0f5e-2b7d-4a91-9e0c-1f2d3c4b5a69';

describe('minorAlias', () => {
  it('has the shape of a generated nick: a listed noun, 4 digits, a tag in the tag range', () => {
    for (let i = 0; i < 200; i++) {
      const a = minorAlias(TEEN, `match-${i}`, 'uk');
      const [noun, digits] = [a.nick.slice(0, a.nick.lastIndexOf(' ')), a.nick.slice(-4)];
      expect(NICK_NOUNS_UK).toContain(noun);
      expect(digits).toMatch(/^\d{4}$/);
      expect(Number.isInteger(a.tag) && a.tag >= 0 && a.tag < 10_000).toBe(true);
    }
    const en = minorAlias(TEEN, 'match-x', 'en');
    expect(NICK_NOUNS_EN).toContain(en.nick.slice(0, en.nick.lastIndexOf(' ')));
  });

  it('is the same within a scope and differs between scopes and players', () => {
    expect(minorAlias(TEEN, 'm1', 'uk')).toEqual(minorAlias(TEEN, 'm1', 'uk'));
    const across = new Set(
      Array.from({ length: 50 }, (_, i) => minorAlias(TEEN, `m${i}`, 'uk').nick),
    );
    expect(across.size).toBeGreaterThan(45);
    expect(minorAlias(TEEN, 'm1', 'uk')).not.toEqual(
      minorAlias('0b1c2d3e-4f50-4a61-8b72-9c8d7e6f5a40', 'm1', 'uk'),
    );
  });

  it('follows the script of the real nick', () => {
    expect(aliasLocale('Лис 1234')).toBe('uk');
    expect(aliasLocale('Fox 1234')).toBe('en');
    expect(aliasLocale('1234')).toBe('uk');
    expect(aliasLocale(null)).toBe('uk');
  });
});
