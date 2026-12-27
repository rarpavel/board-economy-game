/**
 * XP of one match for every human seat and the counting flags (spec #111 decisions 3–5; spec §12 «Прогрес»,
 * «XP у граничних випадках»; meta-game §2.1–2.2, M1–M4; D75, D119, D150, D175, D176, D243, D263). Integer
 * arithmetic in basis points, one floor at the end (M2). Pure: the caller supplies what the database knows.
 */
import type { SeatId } from '@rollisle/engine';
import type { LeagueSkipWhy } from '@rollisle/protocol';
import type { MatchFacts, SeatFacts } from './facts.ts';

export const BP = 10_000;
/** D243: full XP from 40 minutes of match clock. */
export const FULL_CLOCK_MS = 40 * 60_000;
/** D75, M1: bots-only matches from the 4th of the local day. */
export const BOTS_ONLY_FACTOR_BP = 6_000;
export const BOTS_ONLY_FREE_PER_DAY = 3;

export interface MatchContext {
  /** Match clock at the end, pauses excluded (D150). */
  readonly clockMs: number;
  readonly limitMin: number;
  /** «Перша гра» preset (D150): clock factor 1. */
  readonly firstGame: boolean;
  /** «Навчальний темп» (D119). */
  readonly trainingTempo: boolean;
  /** Started with «Покликати друга» (D19, M4): not counted for wins and league. */
  readonly callFriend: boolean;
}

export interface HumanContext {
  readonly seat: SeatId;
  /** Turns a substitute bot played for this seat (#67, `match_seats.turns_substituted`). */
  readonly turnsSubstituted: number;
  /** `users.finished_matches` before this match. */
  readonly finishedBefore: number;
  /** A mutual friend whose friendship predates the match start is in the match (M3). */
  readonly friendInMatch: boolean;
  /** Joined a bot's seat by «Покликати друга» (M4): base by share of rounds. */
  readonly joinedBotSeat: boolean;
  /** The only human of a bots-only match: its ordinal among bots-only finished matches of the local day, from 1. */
  readonly botsOnlyOrdinalToday: number | null;
  /** Linked (non-guest) account. */
  readonly linked: boolean;
  /** Salted device hash at join (#111 decision 5); null = unknown. */
  readonly deviceHash: string | null;
  /** Seats of mutual friends whose friendship predates the match start (З7: a home match needs them). */
  readonly friendSeats?: readonly SeatId[];
}

/**
 * Why a human seat of a match with another human got no league points (З7, shown on the results): `guest` no
 * linked sign-in, `short` the clock stopped under the D243 threshold, `ownTurns` under 50% own turns (or no XP),
 * `callFriend` started with «Покликати друга», `people` fewer than two humans counted, `device` one device, or one
 * network without a friendship between the players.
 */
export type LeagueSkip = LeagueSkipWhy;

export interface XpBreakdown {
  readonly base: number;
  readonly place: number;
  readonly friend: number;
  readonly multiplierBp: number;
  /** Why the XP is 0, when it is. */
  readonly zero: 'leave' | 'earlySurrender' | 'ownTurns' | 'substituted' | null;
  /**
   * Retention audit r3 L7 (spec §25 З443): the bots-only ×0.6 of the day set the multiplier (it is not smaller than
   * the clock's), so the results can say why. Absent otherwise.
   */
  readonly botsCut?: true;
}

export interface SeatXp {
  readonly seat: SeatId;
  readonly xp: number;
  readonly breakdown: XpBreakdown;
  /** Own turns ÷ all turns of the seat, in basis points (analytics `own_moves_share`). */
  readonly ownShareBp: number;
  readonly countedWin: boolean;
  readonly countedProgress: boolean;
  readonly leagueEligible: boolean;
  /** З7: eligible only through a home match (one network, different browsers, friends); capped in the week. */
  readonly leagueHome: boolean;
  /** Set when another human played the match and this seat got no league points. */
  readonly leagueSkip: LeagueSkip | null;
}

/**
 * D263: own turns = turns with an action of the seat, minus those a substitute played. The journal does not say
 * who acted, so a substituted turn that ended on a timeout (never active) is subtracted too: the share errs low,
 * against farming with a substitute.
 */
export function ownShareBp(f: SeatFacts, turnsSubstituted: number): number {
  if (f.turnsTotal === 0) return 0;
  const own = Math.max(0, f.turnsActive - turnsSubstituted);
  return Math.floor((own * BP) / f.turnsTotal);
}

/** Newcomer in their first «Навчальний темп» match (D243): 25% own turns suffice. */
const isNewcomerTraining = (m: MatchContext, h: HumanContext): boolean =>
  m.trainingTempo && h.finishedBefore === 0;

/** D243: wins, achievements, goals and league need clock ≥ max(25% of the limit, 10 min). */
export function clockCounts(m: MatchContext): boolean {
  return m.clockMs >= Math.max((m.limitMin * 60_000) / 4, 10 * 60_000);
}

/** D243 clock factor; «Перша гра» and a newcomer's own «Навчальний темп» get the full factor. */
export function clockFactorBp(m: MatchContext, h: HumanContext): number {
  if (m.firstGame || isNewcomerTraining(m, h)) return BP;
  return Math.min(BP, Math.floor((Math.max(0, m.clockMs) * BP) / FULL_CLOCK_MS));
}

const shareBase = (f: SeatFacts, rounds: number): number =>
  Math.max(30, Math.floor((100 * f.roundsPlayed) / Math.max(1, rounds)));

export function seatXp(
  match: MatchFacts,
  m: MatchContext,
  h: HumanContext,
): Omit<SeatXp, 'leagueEligible' | 'leagueHome' | 'leagueSkip'> {
  const f = match.seats[h.seat];
  if (f === undefined) throw new Error(`no facts for seat ${h.seat}`);
  const share = ownShareBp(f, h.turnsSubstituted);
  const zero = (
    why: XpBreakdown['zero'],
  ): Omit<SeatXp, 'leagueEligible' | 'leagueHome' | 'leagueSkip'> => ({
    seat: h.seat,
    xp: 0,
    breakdown: { base: 0, place: 0, friend: 0, multiplierBp: 0, zero: why },
    ownShareBp: share,
    countedWin: false,
    countedProgress: false,
  });
  if (f.exit === 'leave') return zero('leave');
  if (f.exit === 'surrender' && f.roundsPlayed < 5) return zero('earlySurrender');
  if (2 * h.turnsSubstituted >= f.turnsTotal && h.turnsSubstituted > 0) return zero('substituted');
  if (share < (isNewcomerTraining(m, h) ? 2_500 : 5_000)) return zero('ownTurns');

  const byShare =
    f.exit === 'bankrupt' || f.exit === 'bankruptLeft' || f.exit === 'surrender' || h.joinedBotSeat;
  const base = byShare ? shareBase(f, match.rounds) : h.finishedBefore === 0 ? 150 : 100;
  const place = f.place === 1 ? 30 : f.place === 2 ? 15 : 0;
  const friend = h.friendInMatch ? 30 : 0;
  // M1: the smaller factor applies; they never multiply.
  const botsBp =
    h.botsOnlyOrdinalToday !== null && h.botsOnlyOrdinalToday > BOTS_ONLY_FREE_PER_DAY
      ? BOTS_ONLY_FACTOR_BP
      : BP;
  const clockBp = clockFactorBp(m, h);
  const multiplierBp = Math.min(clockBp, botsBp);
  const xp = Math.floor(((base + place + friend) * multiplierBp) / BP);
  const counts = clockCounts(m);
  return {
    seat: h.seat,
    xp,
    breakdown: {
      base,
      place,
      friend,
      multiplierBp,
      zero: null,
      ...(botsBp < BP && botsBp <= clockBp ? { botsCut: true as const } : {}),
    },
    ownShareBp: share,
    countedWin: f.place === 1 && counts && !m.callFriend,
    countedProgress: xp > 0 && counts,
  };
}

/**
 * Decision 5: other user agent AND other IP (/64). A device hash is `<ua part>.<ip part>` (device.ts); a hash with
 * no dot is one opaque part.
 */
export function differentDevices(a: string, b: string): boolean {
  const [ua1 = '', ip1 = ua1] = a.split('.');
  const [ua2 = '', ip2 = ua2] = b.split('.');
  return ua1 !== ua2 && ip1 !== ip2;
}

/**
 * З7: the same IP part with another user agent: another browser or device on one network (friends on one Wi-Fi).
 * Counts for the league only between friends (`matchXp`); a dotless hash has no IP part to share.
 */
export function sameNetwork(a: string, b: string): boolean {
  const [ua1 = '', ip1] = a.split('.');
  const [ua2 = '', ip2] = b.split('.');
  return ip1 !== undefined && ip2 !== undefined && ua1 !== ua2 && ip1 === ip2;
}

/**
 * XP and flags of every human of a match (decision 5: league needs ≥2 humans with ≥50% own turns on different
 * devices; З7: or on one network with different browsers when they are friends).
 */
export function matchXp(
  match: MatchFacts,
  m: MatchContext,
  humans: readonly HumanContext[],
): SeatXp[] {
  const results = humans.map((h) => seatXp(match, m, h));
  const qualified = humans.filter((h, i) => (results[i]?.ownShareBp ?? 0) >= 5_000);
  // An unknown device never counts as a different one (fail closed).
  const known = qualified.filter((h) => h.deviceHash !== null);
  const hash = (h: HumanContext): string => h.deviceHash ?? '';
  const pairs = known.flatMap((a, i) => known.slice(i + 1).map((b) => [a, b] as const));
  const twoDevices = pairs.some(([a, b]) => differentDevices(hash(a), hash(b)));
  const friends = (a: HumanContext, b: HumanContext): boolean =>
    (a.friendSeats ?? []).includes(b.seat) || (b.friendSeats ?? []).includes(a.seat);
  const home =
    !twoDevices && pairs.some(([a, b]) => sameNetwork(hash(a), hash(b)) && friends(a, b));
  const leagueMatch = qualified.length >= 2 && (twoDevices || home) && !m.callFriend;
  const counts = clockCounts(m);
  const skip = (h: HumanContext, r: (typeof results)[number] | undefined): LeagueSkip | null => {
    // Left or surrendered before round 5: the player knows why, no line.
    if (r?.breakdown.zero === 'leave' || r?.breakdown.zero === 'earlySurrender') return null;
    if (!h.linked) return 'guest';
    if (!counts) return 'short';
    if (r === undefined || !r.countedProgress || r.ownShareBp < 5_000) return 'ownTurns';
    if (m.callFriend) return 'callFriend';
    return qualified.length < 2 ? 'people' : 'device';
  };
  return results.map((r, i) => {
    const h = humans[i];
    const eligible = r.countedProgress && leagueMatch && (h?.linked ?? false);
    return {
      ...r,
      leagueEligible: eligible,
      leagueHome: eligible && home,
      // A newcomer's own «Навчальний темп» counts XP from 25% own turns, the league still needs 50% (D176).
      leagueSkip:
        h === undefined || humans.length < 2
          ? null
          : eligible
            ? r.ownShareBp < 5_000
              ? 'ownTurns'
              : null
            : skip(h, r),
    };
  });
}
