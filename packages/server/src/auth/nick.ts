/**
 * Guest nicks (spec v9 §12 D31, D173; texts-v1 §4.15): «{noun} {4 digits}» from a curated noun list, ≤16
 * characters. Randomness only from crypto.randomInt (AGENTS.md); digits that read as an offensive number are drawn
 * again.
 */
import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { NICK_NOUNS_EN, NICK_NOUNS_UK } from './nick-nouns.ts';

export type NickLocale = 'uk' | 'en';

/** D173: a nick is at most 16 characters. */
export const MAX_NICK_LENGTH = 16;

export interface DenylistEntry {
  readonly entry: string;
  /** `=` in the file: only a whole word counts (short entries that sit inside place and family names). */
  readonly wholeWord: boolean;
}

/** Entries of nick-denylist.txt with their marks, lowercase, comments and blank lines dropped. */
export function readDenylistEntries(): readonly DenylistEntry[] {
  return readFileSync(new URL('./nick-denylist.txt', import.meta.url), 'utf8')
    .split('\n')
    .map((l) => l.trim().toLowerCase())
    .filter((l) => l !== '' && !l.startsWith('#'))
    .map((l) =>
      l.startsWith('=') ? { entry: l.slice(1), wholeWord: true } : { entry: l, wholeWord: false },
    );
}

/** Entries of nick-denylist.txt, lowercase, without marks. */
export function readDenylist(): readonly string[] {
  return readDenylistEntries().map((e) => e.entry);
}

const DENIED_DIGITS: ReadonlySet<string> = new Set(readDenylist().filter((e) => /^\d{4}$/.test(e)));

/** Uniform integer in [0, n). */
export type RandomInt = (n: number) => number;

/**
 * Source of a generated nick's randomness. Only the e2e entry point (`e2e-main.ts`) swaps it, so the scripted
 * Playwright baselines see the same guest nick on every run; `main.ts` keeps crypto.randomInt.
 */
export const nickRandom: { fn: RandomInt } = { fn: randomInt };

export function generateNick(locale: NickLocale, random: RandomInt = nickRandom.fn): string {
  const nouns = locale === 'uk' ? NICK_NOUNS_UK : NICK_NOUNS_EN;
  const noun = nouns[random(nouns.length)] ?? nouns[0] ?? '';
  let digits: string;
  do {
    digits = String(random(10_000)).padStart(4, '0');
  } while (DENIED_DIGITS.has(digits));
  return `${noun} ${digits}`;
}

/**
 * Nick language from the client's Accept-Language: Ukrainian (also the default when the header says nothing) unless
 * the first language the client names is not Ukrainian.
 */
export function nickLocale(acceptLanguage: string | null | undefined): NickLocale {
  const first = (acceptLanguage ?? '').split(',')[0]?.trim().toLowerCase() ?? '';
  if (first === '' || first === '*') return 'uk';
  return first.startsWith('uk') ? 'uk' : 'en';
}
