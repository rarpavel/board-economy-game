/** Scenario audit r4 group 5 H-1 (D438): a rematch handed to another slot keeps the alias scope of the series. */
import { expect, it } from 'vitest';
import { parseRematchBody } from './rematch-elsewhere.ts';

const BASE = {
  seats: 2,
  from: '00000000-0000-4000-8000-0000000000aa',
  settings: {},
  members: [{ userId: 'u1', finishedMatches: 1, botLevel: null }],
};

it('carries the alias scope when the finished match was itself a rematch', () => {
  const scope = '00000000-0000-4000-8000-0000000000bb';
  expect(parseRematchBody({ ...BASE, aliasScope: scope })?.aliasScope).toBe(scope);
});

it('a body without it (an older slot) still parses; the room then scopes by `from`', () => {
  const p = parseRematchBody(BASE);
  expect(p).not.toBeNull();
  expect(p?.aliasScope).toBeUndefined();
});

it('a scope that is not a match id is refused', () => {
  expect(parseRematchBody({ ...BASE, aliasScope: 'not-a-match' })).toBeNull();
});
