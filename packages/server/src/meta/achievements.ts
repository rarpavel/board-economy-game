/**
 * #113: the 30 achievements (meta-game §4 with the D206 fixes of spec 113 decision 3), as pure definitions over a
 * seat's match facts and its match context. The store (achievements-store.ts) applies the progress.
 */
import type { GroupId } from '@rollisle/engine';
import type { SeatFacts } from './facts.ts';

export type AchievementGroup = 'game' | 'social' | 'collection';

/**
 * What one human seat's match brings. `people` = the «люди» gate (D243): ≥2 humans, each with ≥50% own turns,
 * this seat among them. The room-only facts (host, rematch, invite) are false until the room records them.
 */
export interface AchievementInput {
  readonly facts: SeatFacts;
  readonly countedWin: boolean;
  readonly people: boolean;
  /** Humans in the match with ≥50% own turns. */
  readonly humans: number;
  /** User ids of this player's friends among those humans (friendships when the match is processed). */
  readonly friends: readonly string[];
  /** Another of those humans had the «Новачок» badge (no finished match before this one, D132). */
  readonly newcomerOther: boolean;
  readonly host: boolean;
  /** The match was started by «Реванш». */
  readonly rematch: boolean;
  /** A friend joined by this player's link, code or «Покликати друга» and reached the results. */
  readonly invitedFriendFinished: boolean;
}

/** count: progress adds up to `target`; set: distinct keys up to `target`; perKey: one key reaching `target`. */
export type AchievementKind = 'count' | 'set' | 'perKey';

export interface Achievement {
  readonly id: string;
  readonly group: AchievementGroup;
  /** «люди» (M8): needs the people gate. */
  readonly humansOnly: boolean;
  readonly kind: AchievementKind;
  readonly target: number;
  /** count: the increment (0 = none); set/perKey: the keys this match adds to. */
  progress(i: AchievementInput): number | readonly string[];
}

/** Auctions won that the player did not open by declining the purchase (decision 3a). */
const fairAuctions = (f: SeatFacts): number => f.auctionsWon - f.declinedAuctionsWon;
const once = (b: boolean): number => (b ? 1 : 0);

const game = (
  id: string,
  target: number,
  progress: Achievement['progress'],
  kind: AchievementKind = 'count',
): Achievement => ({ id, group: 'game', humansOnly: false, kind, target, progress });
const social = (
  id: string,
  target: number,
  progress: Achievement['progress'],
  kind: AchievementKind = 'count',
): Achievement => ({ id, group: 'social', humansOnly: true, kind, target, progress });
const collection = (g: GroupId, n: number): Achievement => ({
  id: `C0${String(n)}`,
  group: 'collection',
  humansOnly: false,
  kind: 'count',
  target: 1,
  progress: (i) => once(i.facts.groupsCompleted.includes(g)),
});

export const ACHIEVEMENTS: readonly Achievement[] = [
  game('G01', 1, () => 1),
  game('G02', 1, (i) => once(i.facts.groupsCompleted.length > 0)),
  game('G03', 1, (i) => once((i.facts.maxedGroups ?? []).length > 0)),
  game('G04', 1, (i) => once(fairAuctions(i.facts) > 0)),
  game('G05', 25, (i) => fairAuctions(i.facts)),
  game('G06', 1, (i) => once(i.facts.tradesCompleted > 0)),
  game('G07', 25, (i) => i.facts.tradesCompleted),
  game('G08', 1, (i) => once(i.countedWin)),
  game('G09', 10, (i) => once(i.countedWin)),
  game('G10', 1, (i) => once(i.countedWin && i.facts.mortgages === 0)),
  game('G11', 1, (i) => once(i.facts.maxFullGroups >= 2)),
  game('G12', 1, (i) => once(i.facts.maxInfra >= 4)),
  game('G13', 1, (i) => once((i.facts.tradeCompletedGroups ?? []).length > 0)),
  game('G14', 6, (i) => (i.facts.role === null ? [] : [i.facts.role]), 'set'),
  game('G15', 50, () => 1),
  social('S01', 1, (i) => once(i.friends.length > 0)),
  social('S02', 10, (i) => once(i.rematch)),
  social('S03', 1, (i) => once(i.invitedFriendFinished)),
  social('S04', 1, (i) => once(i.humans >= 4)),
  // S05 «Коло друзів» counts friends, not matches (store: onFriendsChanged).
  { id: 'S05', group: 'social', humansOnly: false, kind: 'count', target: 5, progress: () => 0 },
  social('S06', 10, (i) => once(i.host)),
  social('S07', 1, (i) => once(i.newcomerOther)),
  social('S08', 10, (i) => i.friends, 'perKey'),
  collection('A', 1),
  collection('B', 2),
  collection('C', 3),
  collection('D', 4),
  collection('E', 5),
  collection('F', 6),
  {
    id: 'C07',
    group: 'collection',
    humansOnly: false,
    kind: 'set',
    target: 6,
    progress: (i) => i.facts.groupsCompleted,
  },
];

export const ACHIEVEMENT_IDS: readonly string[] = ACHIEVEMENTS.map((a) => a.id);

export interface AchievementStep {
  readonly id: string;
  readonly kind: AchievementKind;
  readonly target: number;
  readonly add: number;
  readonly keys: readonly string[];
}

/**
 * The progress one counted seat makes (the caller applies the gate: only seats with `counted_progress`, M7, D175).
 * Steps without progress are left out.
 */
export function achievementSteps(i: AchievementInput): AchievementStep[] {
  const out: AchievementStep[] = [];
  for (const a of ACHIEVEMENTS) {
    if (a.humansOnly && !i.people) continue;
    const p = a.progress(i);
    if (typeof p === 'number') {
      if (p > 0) out.push({ id: a.id, kind: a.kind, target: a.target, add: p, keys: [] });
    } else if (p.length > 0) {
      out.push({ id: a.id, kind: a.kind, target: a.target, add: 0, keys: [...new Set(p)] });
    }
  }
  return out;
}
