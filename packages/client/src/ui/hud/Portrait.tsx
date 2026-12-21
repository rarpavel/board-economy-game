/**
 * Role portrait in a ring of the player colour (redesign line E). The player capsules of the match are PlayerPanel's
 * (match/PlayerPanel.tsx); audit r2 H23 removed the unused capsule component that no screen showed.
 */
import type { CSSProperties } from 'react';

export type PortraitSize = 'sm' | 'md' | 'lg' | 'xl';

export interface PortraitProps {
  /** Player number 1–5: ring colour. */
  readonly player: number;
  /** Role art URL (skin); without it the initials sit on the player colour. */
  readonly src?: string | undefined;
  readonly initials?: string | undefined;
  readonly size?: PortraitSize;
  readonly bot?: boolean;
}

export function Portrait({ player, src, initials = '', size = 'md', bot = false }: PortraitProps) {
  const style = {
    '--pc': `var(--player-${player})`,
    '--pc-on': `var(--player-${player}-on)`,
  } as CSSProperties;
  return (
    <span className={`rl2-portrait ${size}${bot ? ' bot' : ''}`} style={style} aria-hidden="true">
      {src !== undefined ? (
        <img src={src} alt="" draggable={false} />
      ) : (
        <span className="initials">{initials}</span>
      )}
    </span>
  );
}
