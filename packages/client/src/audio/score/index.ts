/**
 * The soundtrack of each skin, every one a chunk of its own that loads once the sound first plays (spec §25 З580).
 * A skin without its own plays the island's.
 */
import type { Score } from './types.ts';

const SCORES: Readonly<Record<string, () => Promise<{ readonly default: Score }>>> = {
  'skin.ua': () => import('./ua.ts'),
  'skin.island': () => import('./island.ts'),
  'skin.fantasy': () => import('./fantasy.ts'),
  'skin.space': () => import('./space.ts'),
  'skin.steam': () => import('./steam.ts'),
  'skin.reef': () => import('./reef.ts'),
};
const FALLBACK = 'skin.island';

/** The key of the soundtrack a skin plays: its own, else the fallback's. */
export function scoreOf(skin: string): string {
  return Object.hasOwn(SCORES, skin) ? skin : FALLBACK;
}

export async function loadScore(skin: string): Promise<Score> {
  const load = SCORES[scoreOf(skin)];
  if (load === undefined) throw new Error(`no soundtrack for ${skin}`);
  return (await load()).default;
}

/** Skins with a soundtrack of their own (tests, the preview render). */
export const SCORED_SKINS: readonly string[] = Object.keys(SCORES);
