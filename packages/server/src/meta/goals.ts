/**
 * #114 weekly goals (meta-game §5, D206 resolved in docs/specs/114-weekly-goals.md): the pool, the deterministic
 * choice of a week's 3 goals and how one counted match moves each goal. Pure: storage is `goals-store.ts`.
 */
import { createHmac } from 'node:crypto';
import type { SeatFacts } from './facts.ts';

export type GoalGroup = 'game' | 'together';

/** XP of a completed goal (decision 1: 60, so goals stay ≤ 40% of XP at 2 matches a week). */
export const GOAL_XP = 60;

/** What one counted match tells a seat's goals. */
export interface GoalInput {
  readonly facts: SeatFacts;
  /** Seats in the match (W06 needs ≥ 3 players). */
  readonly players: number;
  /** The seat is one of ≥ 2 humans with ≥ 50% own turns (D243). */
  readonly people: boolean;
  /** Friends of the player among those people. */
  readonly friendInMatch: boolean;
  readonly rematch: boolean;
  /** A friend joined by the player's code or link and reached the results. */
  readonly invitedFriendFinished: boolean;
}

/** What a goal gains from one match: an amount, or set keys (W07 roles). */
export type GoalGain = { readonly add: number } | { readonly keys: readonly string[] };

export interface GoalDef {
  readonly id: string;
  readonly group: GoalGroup;
  readonly target: number;
  /** «Разом» goals count only with people (D243). */
  readonly gain: (i: GoalInput) => GoalGain;
  /**
   * Not offered yet; goals already stored keep counting, only the choice skips these. W13: the room records rematches
   * since #113 part 2, but offering it changes the pool of every week (its own small PR). W14: a plain link or code
   * join does not record whose invite it was, so most such goals could not complete.
   */
  readonly offered: boolean;
}

const add = (n: number): GoalGain => ({ add: n });
const once = (b: boolean): GoalGain => add(b ? 1 : 0);

export const GOALS: readonly GoalDef[] = [
  { id: 'W01', group: 'game', target: 3, offered: true, gain: () => add(1) },
  {
    id: 'W02',
    group: 'game',
    target: 1,
    offered: true,
    gain: (i) => once(i.facts.groupsCompleted.length > 0),
  },
  // D206: an auction counts only if the player did not open it by declining the purchase (as #113 G04).
  {
    id: 'W03',
    group: 'game',
    target: 1,
    offered: true,
    gain: (i) => once(i.facts.auctionsWon - i.facts.declinedAuctionsWon > 0),
  },
  { id: 'W04', group: 'game', target: 2, offered: true, gain: (i) => add(i.facts.tradesCompleted) },
  { id: 'W05', group: 'game', target: 3, offered: true, gain: (i) => add(i.facts.levelsBuilt) },
  // D206: not in a duel, where 2nd place is last.
  {
    id: 'W06',
    group: 'game',
    target: 1,
    offered: true,
    gain: (i) => once(i.players >= 3 && i.facts.place <= 2),
  },
  {
    id: 'W07',
    group: 'game',
    target: 2,
    offered: true,
    gain: (i) => ({ keys: i.facts.role === null ? [] : [i.facts.role] }),
  },
  { id: 'W08', group: 'game', target: 10, offered: true, gain: (i) => add(i.facts.rentReceived) },
  // D206: «Збери групу обміном» replaces the discount-corner goal, which depended on the dice.
  {
    id: 'W09',
    group: 'game',
    target: 1,
    offered: true,
    gain: (i) => once((i.facts.tradeCompletedGroups ?? []).length > 0),
  },
  { id: 'W10', group: 'game', target: 1, offered: true, gain: (i) => once(i.facts.maxInfra >= 2) },
  {
    id: 'W11',
    group: 'together',
    target: 1,
    offered: true,
    gain: (i) => once(i.people && i.friendInMatch),
  },
  { id: 'W12', group: 'together', target: 2, offered: true, gain: (i) => once(i.people) },
  {
    id: 'W13',
    group: 'together',
    target: 1,
    offered: false,
    gain: (i) => once(i.people && i.rematch),
  },
  {
    id: 'W14',
    group: 'together',
    target: 1,
    offered: false,
    gain: (i) => once(i.people && i.invitedFriendFinished),
  },
];

export const goalDef = (id: string): GoalDef | undefined => GOALS.find((g) => g.id === id);

/** Slots 0 and 1 hold «Гра» goals, slot 2 the «Разом» goal. */
export const SLOT_GROUPS: readonly GoalGroup[] = ['game', 'game', 'together'];

/**
 * The goals of `group` in the order of the player's stream for the week (M12: HMAC of user and week, so every
 * device and process agrees). Fisher–Yates over 32-bit draws; a small modulo bias is harmless here.
 */
export function goalOrder(key: string, userId: string, week: string, group: GoalGroup): string[] {
  const ids = GOALS.filter((g) => g.group === group && g.offered).map((g) => g.id);
  let block = 0;
  let bytes = Buffer.alloc(0);
  let pos = 0;
  const draw = (): number => {
    if (pos + 4 > bytes.length) {
      bytes = createHmac('sha256', key).update(`${userId}|${week}|${group}|${block++}`).digest();
      pos = 0;
    }
    const v = bytes.readUInt32BE(pos);
    pos += 4;
    return v;
  };
  for (let i = ids.length - 1; i > 0; i--) {
    const j = draw() % (i + 1);
    const a = ids[i];
    const b = ids[j];
    if (a === undefined || b === undefined) continue;
    ids[i] = b;
    ids[j] = a;
  }
  return ids;
}

/** The week's 3 goals by slot: the first in the stream not given last week (M11, M12). */
export function pickGoals(
  key: string,
  userId: string,
  week: string,
  lastWeek: readonly string[],
): string[] {
  const game = goalOrder(key, userId, week, 'game').filter((id) => !lastWeek.includes(id));
  const together = goalOrder(key, userId, week, 'together').filter((id) => !lastWeek.includes(id));
  // A pool smaller than last week's exclusions (not possible with today's pool) falls back to the full order.
  const g = game.length >= 2 ? game : goalOrder(key, userId, week, 'game');
  const t = together.length >= 1 ? together : goalOrder(key, userId, week, 'together');
  return [g[0] ?? 'W01', g[1] ?? 'W02', t[0] ?? 'W12'];
}

/** The replacement for a «Гра» slot: the next in the stream not current, not replaced this week, not last week's. */
export function replacementGoal(
  key: string,
  userId: string,
  week: string,
  exclude: readonly string[],
): string | null {
  return goalOrder(key, userId, week, 'game').find((id) => !exclude.includes(id)) ?? null;
}

/** The ISO week before `week` (`YYYY-Www`). */
export function previousWeek(week: string): string {
  const m = /^(\d{4})-W(\d{2})$/.exec(week);
  if (m === null) throw new Error(`bad week key ${week}`);
  const year = Number(m[1]);
  const w = Number(m[2]);
  // Monday of ISO week 1 is the Monday on or before 4 January.
  const jan4 = Date.UTC(year, 0, 4);
  const dow = (new Date(jan4).getUTCDay() + 6) % 7;
  const monday = jan4 - dow * 86_400_000 + (w - 1) * 7 * 86_400_000;
  const prev = new Date(monday - 7 * 86_400_000 + 3 * 86_400_000); // its Thursday decides the year
  const isoYear = prev.getUTCFullYear();
  const week1 = Date.UTC(isoYear, 0, 4);
  const dow1 = (new Date(week1).getUTCDay() + 6) % 7;
  const n =
    1 +
    Math.round((prev.getTime() - 3 * 86_400_000 - (week1 - dow1 * 86_400_000)) / (7 * 86_400_000));
  return `${isoYear}-W${String(n).padStart(2, '0')}`;
}
