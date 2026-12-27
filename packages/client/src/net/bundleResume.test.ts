// @vitest-environment jsdom
/**
 * Network audit r3 H1: a 426 to any join from the hub follows the match's build. The return card's seat goes to the
 * tab's storage and a code into the query, so the copy of the client opens the same match or room on load.
 */
import { describe, expect, it, vi } from 'vitest';
import { followWithResume } from './bundle.ts';
import { loadSeat } from './connection.ts';

const refusal = { code: 426, message: 'protocol version; build=abc1234' };
const HERE = { pathname: '/', search: '', origin: 'https://rollisle.app' };
const ok = (): typeof fetch => vi.fn(async () => new Response(null, { status: 200 }));

describe('followWithResume', () => {
  it('the return card: stores the seat, then moves the tab to the copy', async () => {
    const assign = vi.fn();
    const storage = window.sessionStorage;
    storage.clear();
    const seat = { matchId: 'm-1', seatToken: null };
    expect(
      await followWithResume(refusal, { seat }, storage, ok(), {
        ...HERE,
        assign,
      } as unknown as Location),
    ).toBe(true);
    expect(loadSeat(storage)).toEqual(seat);
    expect(assign).toHaveBeenCalledWith('https://rollisle.app/b/abc1234/');
  });

  it('a code join: the copy gets the code in the query, which it opens as an invite link', async () => {
    const assign = vi.fn();
    expect(
      await followWithResume(refusal, { code: 'ABCD' }, window.sessionStorage, ok(), {
        ...HERE,
        search: '?x=1',
        assign,
      } as unknown as Location),
    ).toBe(true);
    expect(assign).toHaveBeenCalledWith('https://rollisle.app/b/abc1234/?room=ABCD');
  });

  it('a new room or a rematch: just moves, keeping the query', async () => {
    const assign = vi.fn();
    expect(
      await followWithResume(refusal, undefined, window.sessionStorage, ok(), {
        ...HERE,
        assign,
      } as unknown as Location),
    ).toBe(true);
    expect(assign).toHaveBeenCalledWith('https://rollisle.app/b/abc1234/');
  });

  it('no copy published: stays (the hub says the game was updated)', async () => {
    const assign = vi.fn();
    const gone = vi.fn(async () => new Response(null, { status: 404 }));
    expect(
      await followWithResume(refusal, { code: 'ABCD' }, window.sessionStorage, gone, {
        ...HERE,
        assign,
      } as unknown as Location),
    ).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  it('a call link stays: the copy could not reopen it', async () => {
    const assign = vi.fn();
    const fetchFn = ok();
    expect(
      await followWithResume(refusal, { stay: true }, window.sessionStorage, fetchFn, {
        ...HERE,
        assign,
      } as unknown as Location),
    ).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });
});
