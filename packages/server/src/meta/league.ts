/**
 * #115 weekly friends league (meta-game §6, D202, D176): points of one match and the ranking of a week. Pure: the
 * reads are `league-store.ts`.
 */

/** Matches that count towards a week's score (D202). */
export const LEAGUE_BEST = 5;
/** З7: of the best 5, at most 3 home matches (one network, different browsers, friends): a cap on farming with a second account. */
export const LEAGUE_HOME_MAX = 3;

/**
 * Decision 1: place 1 → 3, place 2 → 2, others 1; the last place always 1 (a duel gives 3 and 1). Null when the seat
 * has no league place: not league-eligible, or under 50% own turns (D176; the others keep theirs).
 */
export function leaguePoints(
  place: number,
  seats: number,
  eligible: boolean,
  ownShareBp: number,
): number | null {
  if (!eligible || ownShareBp < 5_000) return null;
  if (place >= seats) return 1;
  return place === 1 ? 3 : place === 2 ? 2 : 1;
}

export interface LeagueMatch {
  readonly userId: string;
  readonly points: number;
  readonly win: boolean;
  readonly finishedAt: Date;
  /** З7: counted as a home match. */
  readonly home?: boolean;
}

/** The counted matches, best first: the best 5, home matches beyond LEAGUE_HOME_MAX skipped (З7). */
function bestOf(sorted: readonly LeagueMatch[]): LeagueMatch[] {
  const out: LeagueMatch[] = [];
  let home = 0;
  for (const m of sorted) {
    if (out.length === LEAGUE_BEST) break;
    if (m.home === true) {
      if (home === LEAGUE_HOME_MAX) continue;
      home += 1;
    }
    out.push(m);
  }
  return out;
}

/** З7: the week's wins without home matches past the first LEAGUE_HOME_MAX of the week (the tiebreak can't be farmed). */
function winsOf(mine: readonly LeagueMatch[]): number {
  const byTime = [...mine].sort((a, b) => a.finishedAt.getTime() - b.finishedAt.getTime());
  let home = 0;
  let wins = 0;
  for (const m of byTime) {
    if (m.home === true) {
      home += 1;
      if (home > LEAGUE_HOME_MAX) continue;
    }
    if (m.win) wins += 1;
  }
  return wins;
}

export interface WeekRow {
  readonly userId: string;
  /** Sum of the best 5 matches. */
  readonly points: number;
  readonly wins: number;
  readonly matches: number;
  /** When the counted set was complete (the latest of its matches); null without matches. */
  readonly reachedAt: Date | null;
  /** 1-based. */
  readonly place: number;
}

/**
 * Decision 2: every player of `userIds` over the same week window. Score desc, then wins desc, then who reached the
 * score earlier; the earliest of equal matches is counted first, so the score is reached as early as possible.
 */
export function rankWeek(userIds: readonly string[], matches: readonly LeagueMatch[]): WeekRow[] {
  const rows = userIds.map((userId) => {
    const mine = matches
      .filter((m) => m.userId === userId)
      .sort((a, b) => b.points - a.points || a.finishedAt.getTime() - b.finishedAt.getTime());
    const best = bestOf(mine);
    const reached = best.reduce<number | null>(
      (t, m) => (t === null ? m.finishedAt.getTime() : Math.max(t, m.finishedAt.getTime())),
      null,
    );
    return {
      userId,
      points: best.reduce((s, m) => s + m.points, 0),
      wins: winsOf(mine),
      matches: mine.length,
      reachedAt: reached === null ? null : new Date(reached),
    };
  });
  rows.sort(
    (a, b) =>
      b.points - a.points ||
      b.wins - a.wins ||
      (a.reachedAt?.getTime() ?? Infinity) - (b.reachedAt?.getTime() ?? Infinity) ||
      (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0),
  );
  return rows.map((r, i) => ({ ...r, place: i + 1 }));
}
