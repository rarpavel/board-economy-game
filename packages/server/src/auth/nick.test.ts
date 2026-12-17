/** Spec #69 §6: guest nicks (D31, D173). */
import { randomInt } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { generateNick, MAX_NICK_LENGTH, nickLocale, readDenylist } from './nick.ts';
import { NICK_NOUNS_EN, NICK_NOUNS_UK } from './nick-nouns.ts';

const SHAPE = /^[\p{L}]+ \d{4}$/u;
const denylist = readDenylist();
const deniedNumbers = denylist.filter((e) => /^\d{4}$/.test(e));
const deniedWords = denylist.filter((e) => !/^\d+$/.test(e));

describe('generateNick', () => {
  for (const locale of ['uk', 'en'] as const) {
    it(`${locale}: 10 000 draws from crypto.randomInt fit the shape, the length and the denylist`, () => {
      const nouns = new Set(locale === 'uk' ? NICK_NOUNS_UK : NICK_NOUNS_EN);
      for (let i = 0; i < 10_000; i++) {
        const nick = generateNick(locale, randomInt);
        expect(nick).toMatch(SHAPE);
        expect([...nick].length).toBeLessThanOrEqual(MAX_NICK_LENGTH);
        const [noun = '', digits = ''] = nick.split(' ');
        expect(nouns.has(noun)).toBe(true);
        expect(deniedNumbers).not.toContain(digits);
      }
    });
  }

  it('draws the digits again when they read as an offensive number', () => {
    // First draw = noun 0, then 1488 (denied), then 7.
    const draws = [0, 1488, 7];
    const nick = generateNick('en', () => draws.shift() ?? 0);
    expect(nick).toBe(`${NICK_NOUNS_EN[0]} 0007`);
  });

  it('keeps leading zeros', () => {
    const draws = [1, 42];
    expect(generateNick('uk', () => draws.shift() ?? 0)).toBe(`${NICK_NOUNS_UK[1]} 0042`);
  });
});

describe('noun list', () => {
  it('has 60 distinct nouns per language, one word of letters, ≤11 characters', () => {
    for (const nouns of [NICK_NOUNS_UK, NICK_NOUNS_EN]) {
      expect(nouns).toHaveLength(60);
      expect(new Set(nouns).size).toBe(60);
      for (const n of nouns) {
        expect(n).toMatch(/^[\p{L}]+$/u);
        expect([...n].length).toBeLessThanOrEqual(MAX_NICK_LENGTH - 5);
      }
    }
  });

  it('has no noun that contains a denylisted word', () => {
    expect(deniedWords.length).toBeGreaterThan(0);
    for (const n of [...NICK_NOUNS_UK, ...NICK_NOUNS_EN]) {
      const lower = n.toLowerCase();
      for (const w of deniedWords) expect(lower.includes(w), `${n} contains ${w}`).toBe(false);
    }
  });

  it('denies the numbers the spec names', () => {
    expect(deniedNumbers).toEqual(expect.arrayContaining(['1488', '8814']));
  });
});

describe('nickLocale', () => {
  it('Ukrainian unless the first language the client names is another one', () => {
    expect(nickLocale(null)).toBe('uk');
    expect(nickLocale('')).toBe('uk');
    expect(nickLocale('*')).toBe('uk');
    expect(nickLocale('uk-UA,uk;q=0.9,en;q=0.8')).toBe('uk');
    expect(nickLocale('UK')).toBe('uk');
    expect(nickLocale('en-GB,en;q=0.9')).toBe('en');
    expect(nickLocale('de-DE,uk;q=0.5')).toBe('en');
  });
});
