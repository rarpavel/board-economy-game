/** #72 decision 5: the `build` message names the server build; it is additive, so PROTOCOL_VERSION stays. */
import { describe, expect, it } from 'vitest';
import { ServerMessage } from './index.ts';

describe('build message', () => {
  it('carries a deploy label', () => {
    const sha = '0dc8db1a53fc350d090abf1a6163ed150d2ec41d';
    expect(ServerMessage.parse({ type: 'build', serverBuild: sha })).toEqual({
      type: 'build',
      serverBuild: sha,
    });
    expect(ServerMessage.safeParse({ type: 'build', serverBuild: 'dev' }).success).toBe(true);
  });

  it('refuses anything that is not a label', () => {
    for (const serverBuild of ['', 'a b', '..', '../x', 'abc', 'A1B2C3D4', 'f'.repeat(41), 7]) {
      expect(ServerMessage.safeParse({ type: 'build', serverBuild }).success).toBe(false);
    }
    expect(ServerMessage.safeParse({ type: 'build', serverBuild: 'dev', x: 1 }).success).toBe(
      false,
    );
  });
});
