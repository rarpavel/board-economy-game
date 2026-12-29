import { afterEach, describe, expect, it } from 'vitest';
import { matchSetup, rolePickFloor } from './deal.ts';

/** Issue 341: the e2e servers give more time to pick a role (ROLE_PICK_MIN_SEC); the product's time does not change. */
describe('role pick floor', () => {
  afterEach(() => {
    rolePickFloor.sec = 0;
  });

  it('is off by default: 10 s, 20 s at a calm or a learning pace', () => {
    expect(matchSetup(2).settings.rolePickSec).toBe(10);
    expect(matchSetup(2, { calmPace: true }).settings.rolePickSec).toBe(20);
    expect(matchSetup(2, { learningPace: true }).settings.rolePickSec).toBe(20);
  });

  it('raises a shorter pick and nothing else', () => {
    const plain = matchSetup(2).settings;
    rolePickFloor.sec = 30;
    expect(matchSetup(2).settings).toEqual({ ...plain, rolePickSec: 30 });
  });

  it('does not cut a longer pick', () => {
    rolePickFloor.sec = 15;
    expect(matchSetup(2, { calmPace: true }).settings.rolePickSec).toBe(20);
  });
});
