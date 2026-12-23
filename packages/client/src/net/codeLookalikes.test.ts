/**
 * Scenario audit r2 group 1 M-1 and M-2 review: Cyrillic look-alikes from a Ukrainian keyboard read as the code's
 * Latin letters; the guest sign-in's own limit is not told «10 minutes».
 */
import { describe, expect, it } from 'vitest';
import { codeChars, joinFailure, normaliseCode } from './connection.ts';

describe('room code look-alikes', () => {
  it('Cyrillic Р, К, Н… are the Latin letters', () => {
    expect(codeChars(' рк 7н ')).toBe('PK7H');
    expect(normaliseCode('РКН7АМ')).toBe('PKH7AM');
  });

  it('a character no code has stays', () => {
    expect(codeChars('rq0')).toBe('RQ0');
    expect(normaliseCode('RQ0RQ0')).toBeNull();
  });
});

describe('429 sources', () => {
  it('the guest sign-in limit is its own notice', () => {
    expect(joinFailure({ code: 429, message: 'guest sign-in failed (429)' })).toBe('guestLimited');
    expect(joinFailure({ code: 429, message: 'rate limited, retry after 60 s' })).toBe(
      'rateLimited',
    );
  });
});
