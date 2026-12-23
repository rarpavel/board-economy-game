/**
 * Tech-lead audit r1 L5: every table that points at a user (a foreign key to users, or a `user_id` column, which the
 * match tables keep without a key) either has a merge step (a guest's data moves to the
 * account it signs into) or is named here with why it stays with the guest and goes with it. A new per-user table
 * fails this test until its author decides which, next to its delete step (see merge.ts).
 */
import { getTableColumns, getTableName, isTable } from 'drizzle-orm';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import * as schema from '../db/schema.ts';
import { MERGE_STEPS } from './merge.ts';

/** Table → the merge step that moves its rows. */
const MERGED: Readonly<Record<string, string>> = {
  match_seats: 'matchSeats',
  match_results: 'matchResults',
  user_progress: 'userProgress',
  blocks: 'friends',
  friend_requests: 'friends',
  friendships: 'friends',
  reports: 'friends',
  moderation_log: 'friends',
  invites: 'invites',
  user_achievements: 'achievements',
  user_achievement_sets: 'achievements',
  user_weekly_goals: 'weeklyGoals',
  user_ledger: 'userLedger',
  entitlements: 'shop',
  skin_wants: 'shop',
  skin_trials: 'shop',
  push_subscriptions: 'push',
  push_log: 'push',
  push_prefs: 'push',
};

/** Table → why the guest's rows are dropped with the guest, not merged. */
const LEFT_WITH_GUEST: Readonly<Record<string, string>> = {
  accounts: 'Better Auth: the login being linked already belongs to the account',
  sessions: 'Better Auth: the guest is signed out and the account signs in',
  checkouts:
    'D72: a guest cannot buy (POST /api/purchases answers needs_account), so a guest has no checkout',
  skin_trial_tokens: '#119: single-use tokens for one solo match; the account asks for its own',
  user_appearance:
    'the account keeps its own look, as it keeps its nick (users step); rewards still merge',
  moderation_log:
    'D313: the log keeps the decision; deleting the guest sets target_user to null (whether it should follow the ' +
    'person to the account, as reports do, is open with the safety work)',
  league_week_summaries:
    "#115: computed on the account's first read of a week from match_results (moved by the matchResults step); " +
    'a week the account already read keeps its own summary',
};

function tablesPointingAtUsers(): string[] {
  const out: string[] = [];
  for (const value of Object.values(schema)) {
    if (!isTable(value) || value === schema.users) continue;
    const fks = getTableConfig(value as PgTable).foreignKeys;
    const keyed = fks.some((fk) => fk.reference().foreignTable === schema.users);
    const userColumn = Object.values(getTableColumns(value)).some((c) => c.name === 'user_id');
    if (keyed || userColumn) out.push(getTableName(value));
  }
  return out.sort();
}

describe('guest merge covers every per-user table', () => {
  it('each table with a reference to users is merged or named as left with the guest', () => {
    const decided = [...Object.keys(MERGED), ...Object.keys(LEFT_WITH_GUEST)].sort();
    expect(tablesPointingAtUsers()).toEqual(decided);
  });

  it('the named merge steps exist', () => {
    const steps = new Set(MERGE_STEPS.map((step) => step.name));
    expect(Object.values(MERGED).filter((name) => !steps.has(name))).toEqual([]);
  });
});
