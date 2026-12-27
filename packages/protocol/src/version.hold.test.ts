/**
 * Network audit r3 H1 (26.12): PROTOCOL_VERSION stays 8 until a 426 from any join is followed to the match's build
 * (the fix lifts this test). A bump before it would leave closed tabs, invite links and rematches of matches on the
 * old server at «Немає зв'язку» on the first deploy.
 */
import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from './version.ts';

describe('protocol version hold (network audit r3 H1)', () => {
  it('is not bumped before the fix of H1 is in main and deployed', () => {
    expect(PROTOCOL_VERSION).toBe(8);
  });
});
