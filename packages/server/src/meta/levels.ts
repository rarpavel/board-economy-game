/**
 * Levels from total XP (spec #111 decision 6; spec §12 «150 + 40 × (L − 1)», meta-game §2.3, D206, M5): the
 * formula up to level 20 (9 690 XP), then 750 XP per level to 30 (17 190 XP); after 30 every 750 XP adds a star.
 */
export const MAX_LEVEL = 30;
const FORMULA_UNTIL = 20;
export const LATE_LEVEL_XP = 750;

/** XP to go from level `l` to `l + 1`. */
export function levelCost(l: number): number {
  if (l < 1 || l >= MAX_LEVEL) throw new Error(`no level after ${l}`);
  return l < FORMULA_UNTIL ? 150 + 40 * (l - 1) : LATE_LEVEL_XP;
}

/** Total XP needed for level `l` (level 1 = 0). */
export function xpForLevel(l: number): number {
  let total = 0;
  for (let i = 1; i < l; i++) total += levelCost(i);
  return total;
}

export const MAX_LEVEL_XP = xpForLevel(MAX_LEVEL);

export interface LevelState {
  readonly level: number;
  /** After level 30: one per further 750 XP, without rewards (D206). */
  readonly stars: number;
}

export function levelOf(xpTotal: number): LevelState {
  let level = 1;
  while (level < MAX_LEVEL && xpTotal >= xpForLevel(level + 1)) level++;
  const stars = level === MAX_LEVEL ? Math.floor((xpTotal - MAX_LEVEL_XP) / LATE_LEVEL_XP) : 0;
  return { level, stars };
}

/** What «Профіль» shows of the level (UI redesign S9): XP into the current level and that level's cost. */
export interface ProgressView {
  readonly level: number;
  readonly stars: number;
  readonly xpTotal: number;
  /** XP earned since the current level began. */
  readonly xp: number;
  /** XP from the current level to the next; null at level 30, which has no next level. */
  readonly next: number | null;
}

export function progressOf(xpTotal: number): ProgressView {
  const total = Math.max(0, Math.trunc(xpTotal));
  const { level, stars } = levelOf(total);
  if (level === MAX_LEVEL) return { level, stars, xpTotal: total, xp: 0, next: null };
  return { level, stars, xpTotal: total, xp: total - xpForLevel(level), next: levelCost(level) };
}
