/** Scenario audit r7 group 3 L-2 (spec §25 З446): the hub asks with the link's code and reads `sameRoom`. */
import { describe, expect, it, vi } from 'vitest';
import { askMyReturn } from './myMatch.ts';

const ID = '11111111-2222-4333-8444-555555555555';

describe('askMyReturn with a link code', () => {
  it('sends the code and reads sameRoom', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json({ matchId: ID, sameRoom: true }));
    expect(await askMyReturn('http://s', 'tok', fetchFn, 'AB CD')).toEqual({
      matchId: ID,
      waiting: false,
      sameRoom: true,
    });
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe('http://s/api/me/match?code=AB%20CD');
  });
  it('without a code: the old request and no sameRoom', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json({ matchId: ID }));
    expect(await askMyReturn('http://s', 'tok', fetchFn)).toEqual({ matchId: ID, waiting: false });
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe('http://s/api/me/match');
  });
});
