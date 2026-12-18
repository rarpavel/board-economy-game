import { describe, expect, it } from 'vitest';
import { leagueFromUrl } from './invite.ts';

describe('the weekly push link (issue 115)', () => {
  it('only /league opens the league', () => {
    expect(leagueFromUrl('/league')).toBe(true);
    expect(leagueFromUrl('/league/')).toBe(true);
    expect(leagueFromUrl('/league/x')).toBe(false);
    expect(leagueFromUrl('/')).toBe(false);
  });
});
