/**
 * #100: product events the meta worker reports after a finished match: `game_end` per human seat (texts-v1 §10;
 * the worker knows place, XP, the league gate and the own-moves share) and `level_up`. Fire and forget.
 */
import type { OnLevelUp, OnSeatEnd, SeatEnd } from '../meta/worker.ts';
import type { Analytics } from './analytics.ts';
import type { EventProps } from '@rollisle/protocol';

export function gameEndProps(end: SeatEnd): EventProps<'game_end'> {
  return {
    match_id: end.matchId,
    place: end.place,
    players: end.players,
    reason: end.reason,
    emergency_time: end.emergencyTime,
    real_min: end.realMin,
    clock_min: end.clockMin,
    rounds: end.rounds,
    xp: end.xp,
    league_counted: end.leagueCounted,
    own_moves_share: end.ownMovesShareBp,
    is_first_match: end.isFirstMatch,
    // D132/D118: «Новий» = no finished match before this one, the same test as the first match for now.
    is_newbie: end.isFirstMatch,
    ...(end.play === undefined
      ? {}
      : {
          exit: end.play.exit,
          rounds_played: end.play.roundsPlayed,
          properties_bought: end.play.propertiesBought,
          levels_built: end.play.levelsBuilt,
          mortgages: end.play.mortgages,
          auctions_won: end.play.auctionsWon,
          trades_completed: end.play.tradesCompleted,
        }),
  };
}

export function metaEventHooks(analytics: Analytics): {
  readonly onLevelUp: OnLevelUp;
  readonly onSeatEnd: OnSeatEnd;
} {
  return {
    onLevelUp: (up) => void analytics.track(up.userId, 'level_up', { level: up.to }),
    onSeatEnd: (end) => void analytics.track(end.userId, 'game_end', gameEndProps(end)),
  };
}
