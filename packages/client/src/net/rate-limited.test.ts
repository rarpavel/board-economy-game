import { describe, expect, it } from 'vitest';
import { joinFailure } from './connection.ts';

describe('#70: too many attempts', () => {
  it('a 429 from matchmaking or the guest sign-in reads as rateLimited', () => {
    expect(joinFailure({ code: 429, message: 'rate limited, retry after 60 s' })).toBe(
      'rateLimited',
    );
  });
});
