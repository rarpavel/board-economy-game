/**
 * HUD bar over the board (redesign line E, plan decision 4; closes the unlabelled clocks, H15): standing pill, optional
 * global event pill, round with its progress and the match clock under a caption, and the ☰ menu button. Every text and
 * icon comes from the caller (texts-v1, icon set of line A).
 */
import type { ReactNode } from 'react';
import { share } from './Dock.tsx';

export type PillTone = 'dark' | 'honey' | 'light';

export interface HudPillProps {
  readonly children: ReactNode;
  readonly tone?: PillTone;
  readonly icon?: ReactNode;
  readonly className?: string;
  readonly testId?: string;
}

export function HudPill({ children, tone = 'dark', icon, className, testId }: HudPillProps) {
  const cls = ['rl2-pill', tone === 'dark' ? '' : tone, className ?? ''].filter(Boolean).join(' ');
  return (
    <span className={cls} data-testid={testId}>
      {icon !== undefined && (
        <span className="icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="text">{children}</span>
    </span>
  );
}

export interface HudMenu {
  /** Accessible name, e.g. «Меню». */
  readonly label: string;
  readonly icon: ReactNode;
  readonly onClick: () => void;
  readonly expanded?: boolean;
  /** Count badge (unread, pending). */
  readonly badge?: number;
  /** Spoken with the label when there is a badge; the bare count otherwise. */
  readonly badgeLabel?: string;
  /** What the button opens: the ☰ panel is a dialog unless it is an ARIA menu. */
  readonly popup?: 'dialog' | 'menu';
}

export interface HudBarProps {
  /** Standing, e.g. «Ти 2-й · −180». */
  readonly place?: ReactNode;
  /** Global event in force, honey. */
  readonly event?: ReactNode;
  readonly eventIcon?: ReactNode;
  /** Round caption, e.g. «Раунд 7». */
  readonly round: ReactNode;
  /** Share of the match limit already played, 0–1; no bar when null. */
  readonly progress?: number | null;
  /** Match clock, e.g. «23:10 / 40:00». */
  readonly clock?: ReactNode;
  /** Caption under the clock so it is never an unexplained number, e.g. «до кінця партії». */
  readonly clockCaption?: ReactNode;
  readonly menu: HudMenu;
  /** Landmark name, e.g. «Стан партії». */
  readonly label: string;
  readonly testId?: string;
}

export function HudBar({
  place,
  event,
  eventIcon,
  round,
  progress = null,
  clock,
  clockCaption,
  menu,
  label,
  testId,
}: HudBarProps) {
  return (
    <header className="rl2-hud" aria-label={label} data-testid={testId}>
      {place !== undefined && <HudPill className="place">{place}</HudPill>}
      {event !== undefined && (
        <HudPill tone="honey" icon={eventIcon} className="event">
          {event}
        </HudPill>
      )}
      <span className="spacer" />
      <span className="rl2-pill round">
        <span className="label">
          <span>{round}</span>
          {clockCaption !== undefined && <small>{clockCaption}</small>}
        </span>
        {progress !== null && (
          <span className="bar" aria-hidden="true">
            <span style={{ width: `${share(progress) * 100}%` }} />
          </span>
        )}
        {clock !== undefined && <span className="clock">{clock}</span>}
      </span>
      <button
        type="button"
        className="rl2-ibtn"
        aria-label={
          menu.badge !== undefined && menu.badge > 0
            ? `${menu.label}, ${menu.badgeLabel ?? String(menu.badge)}`
            : menu.label
        }
        aria-haspopup={menu.popup ?? 'dialog'}
        aria-expanded={menu.expanded}
        onClick={menu.onClick}
      >
        {menu.icon}
        {menu.badge !== undefined && menu.badge > 0 && (
          <span className="rl2-count" aria-hidden="true">
            {menu.badge}
          </span>
        )}
      </button>
    </header>
  );
}
