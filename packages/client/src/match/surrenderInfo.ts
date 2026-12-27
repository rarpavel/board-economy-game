/**
 * Scenarios r4 group 2 L-1: «Здатися» before round 5 gives 0 XP (D75); later it gives XP for the rounds played (D150,
 * server meta/xp.ts `roundsPlayed < 5`), so the warning names the rule that applies now.
 */
export function surrenderInfoKey(
  round: number | undefined,
): 'ui.match.surrenderInfo' | 'ui.match.surrenderInfoLate' {
  return round !== undefined && round >= 5
    ? 'ui.match.surrenderInfoLate'
    : 'ui.match.surrenderInfo';
}
