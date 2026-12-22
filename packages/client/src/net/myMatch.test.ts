import { describe, expect, it } from 'vitest';
import { fetchMyMatch } from './myMatch.ts';

const ID = '00000000-0000-4000-8000-000000000001';
const answer =
  (status: number, body: unknown): typeof fetch =>
  () =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));

describe('fetchMyMatch (network audit r1 H3)', () => {
  it('returns the match id of a 200 answer', async () => {
    expect(await fetchMyMatch('http://x', 't', answer(200, { matchId: ID }))).toBe(ID);
  });

  it('reads none, an error, a bad id and a failed fetch as null', async () => {
    expect(await fetchMyMatch('http://x', 't', answer(200, { matchId: null }))).toBeNull();
    expect(await fetchMyMatch('http://x', 't', answer(401, {}))).toBeNull();
    expect(await fetchMyMatch('http://x', 't', answer(200, { matchId: '../x' }))).toBeNull();
    expect(await fetchMyMatch('http://x', 't', () => Promise.reject(new Error('x')))).toBeNull();
  });
});
