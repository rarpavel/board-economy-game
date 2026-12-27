/** Scenario audit r4 group 5 H-1 (D438): the additive `selfAlias` message names a 13–17 player's own alias. */
import { expect, it } from 'vitest';
import { ServerMessage } from './index.ts';

it('carries one non-empty nick and nothing else', () => {
  const msg = { type: 'selfAlias', nick: 'Бухта 0932' };
  expect(ServerMessage.parse(msg)).toEqual(msg);
  for (const bad of [
    { type: 'selfAlias', nick: '' },
    { type: 'selfAlias', nick: 'x'.repeat(65) },
    { type: 'selfAlias', nick: 'A', userId: 'u1' },
    { type: 'selfAlias' },
  ])
    expect(ServerMessage.safeParse(bad).success).toBe(false);
});
