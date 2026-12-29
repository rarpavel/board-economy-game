/**
 * Spec §25 З610: a skin's own life beside the island's (life.ts), one module per skin, loaded only when a match shows that
 * skin and may animate it. A skin without a row here lives as the island does.
 */
import type { SkinLifeFactory } from './kit.ts';

const MODULES: Readonly<Record<string, () => Promise<{ readonly create: SkinLifeFactory }>>> = {
  fantasy: () => import('./fantasy.ts'),
  reef: () => import('./reef.ts'),
  space: () => import('./space.ts'),
  steam: () => import('./steam.ts'),
};

export function hasSkinLife(skin: string): boolean {
  return Object.hasOwn(MODULES, skin);
}

/** The skin's module; null when it has none or the file did not load (the board then lives as the island does). */
export async function loadSkinLife(skin: string): Promise<SkinLifeFactory | null> {
  if (!hasSkinLife(skin)) return null;
  try {
    return (await MODULES[skin]?.())?.create ?? null;
  } catch {
    return null;
  }
}
