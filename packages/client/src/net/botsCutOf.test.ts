/** Retention audit r3 L7 (spec §25 З443): `botsCutOf` reads `botsCut` of this match's last result only. */
import { describe, expect, it, vi } from 'vitest';
import { botsCutOf, parseLastResult } from './lastResult.ts';

vi.mock('../app/endpoint.ts', () => ({
  ENDPOINT: 'http://test',
  TOKENS: { get: async () => 'tok' },
}));

const ID = '11111111-2222-4333-8444-555555555555';
const OTHER = '11111111-2222-4333-8444-666666666666';
const answer = (result: object) => vi.fn<typeof fetch>(async () => Response.json({ result }));
const base = { place: 2, xp: 60, levelTo: null, short: false, byBot: false };

describe('botsCutOf', () => {
  it('true only for this match with botsCut and XP', async () => {
    expect(await botsCutOf(ID, answer({ ...base, matchId: ID, botsCut: true }))).toBe(true);
    expect(await botsCutOf(ID, answer({ ...base, matchId: OTHER, botsCut: true }))).toBe(false);
    expect(await botsCutOf(ID, answer({ ...base, matchId: ID, botsCut: false }))).toBe(false);
    expect(await botsCutOf(ID, answer({ ...base, matchId: ID }))).toBe(false);
  });
  it('no XP is never a cut', () => {
    expect(
      parseLastResult({ result: { ...base, xp: 0, matchId: ID, botsCut: true } })?.botsCut,
    ).toBe(false);
  });
});
