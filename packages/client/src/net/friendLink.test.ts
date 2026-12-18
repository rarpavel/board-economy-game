import { describe, expect, it } from 'vitest';
import { friendFromUrl } from './invite.ts';

describe('friend code links (issue 110 decision 4)', () => {
  it('reads /f/{code} in the room-code alphabet, nothing else', () => {
    expect(friendFromUrl('/f/abcd34')).toBe('ABCD34');
    expect(friendFromUrl('/f/ABCD34/')).toBe('ABCD34');
    expect(friendFromUrl('/f/%E0%A4%A')).toBeNull();
    expect(friendFromUrl('/f/no')).toBeNull();
    expect(friendFromUrl('/r/ABCD34')).toBeNull();
  });
});
