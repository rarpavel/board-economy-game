/**
 * Issue 112 decision 5 (D182): what another player wears, where the room shows it. The frame is the outer 3 px ring
 * around the avatar, outside the timer ring; the title sits under the name in the waiting room, the results and the
 * player card, never in the match HUD. Without a frame the avatar is left as it is (no extra ring, same size).
 */
import type { Appearance } from '@rollisle/protocol';
import type { ReactNode } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { wornName } from './wardrobe.ts';

/** Appearance by seat (or lobby slot) from the room's `appearance` (`lobbyAppearance`) list. */
export function appearanceMap<K extends 'seat' | 'slot'>(
  list: readonly ({ readonly appearance: Appearance } & Record<K, number>)[],
  key: K,
): ReadonlyMap<number, Appearance> {
  return new Map(list.map((e) => [e[key], e.appearance] as const));
}

export function FrameRing({
  frame,
  children,
}: {
  frame?: string | undefined;
  children: ReactNode;
}) {
  if (frame === undefined) return <>{children}</>;
  return (
    <span className="frame-ring" data-frame={frame} data-testid="frame-ring">
      {children}
    </span>
  );
}

export function WornTitle({ id }: { id?: string | undefined }) {
  const { locale } = useI18n();
  const name = wornName(id, locale);
  if (name === null) return null;
  return (
    <span className="worn-title" data-testid="worn-title">
      {name}
    </span>
  );
}
