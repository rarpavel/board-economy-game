// @vitest-environment jsdom
/**
 * Network audit r4 M3: a «Покликати друга» link whose match runs on an older server follows the match's build; the
 * copy of the client finds the link in `?call=` (`/c/` is served at the root only).
 */
import { describe, expect, it, vi } from 'vitest';
import { followWithResume } from './bundle.ts';
import { callFromLocation } from './invite.ts';

const refusal = { code: 426, message: 'protocol version; build=abc1234' };
const ID = 'Ab3dE5gH9k';

describe('a call link on another build', () => {
  it('moves the tab to the copy with the link in the query', async () => {
    const assign = vi.fn();
    const fetchFn = vi.fn(async () => new Response(null, { status: 200 }));
    expect(
      await followWithResume(refusal, { call: ID }, window.sessionStorage, fetchFn, {
        pathname: `/c/${ID}`,
        search: '',
        origin: 'https://rollisle.app',
        assign,
      } as unknown as Location),
    ).toBe(true);
    expect(assign).toHaveBeenCalledWith(`https://rollisle.app/b/abc1234/?call=${ID}`);
  });

  it('the copy reads the link from the query, the root from the path', () => {
    expect(callFromLocation('/b/abc1234/', `?call=${ID}`)).toBe(ID);
    expect(callFromLocation(`/c/${ID}`, '')).toBe(ID);
    expect(callFromLocation('/', '?call=short')).toBeNull();
    expect(callFromLocation('/', '?call=Ab3dE5gH9k%2F..')).toBeNull();
    expect(callFromLocation('/', '')).toBeNull();
  });
});
