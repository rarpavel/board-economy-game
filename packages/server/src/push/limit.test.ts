/** Spec §25 З560: a friend's invite is not lost to an earlier push of the day; the weekly summary gives way. */
import { expect, it } from 'vitest';
import type { PushKind } from '../db/schema.ts';
import { limitUsed, URGENT_PER_DAY } from './policy.ts';

it('invites and rematches share 5 a day; the weekly summary neither uses them up nor shares a day', () => {
  expect(limitUsed('friendInvite', ['weekly'])).toBe(false);
  const four: PushKind[] = ['friendInvite', 'rematch', 'friendInvite', 'rematch'];
  expect(four).toHaveLength(URGENT_PER_DAY - 1);
  expect(limitUsed('rematch', [...four, 'weekly'])).toBe(false);
  expect(limitUsed('friendInvite', [...four, 'rematch'])).toBe(true);
  expect(limitUsed('weekly', [])).toBe(false);
  expect(limitUsed('weekly', ['friendInvite'])).toBe(true);
});
