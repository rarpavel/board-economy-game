/**
 * Dock of the match (redesign line E, plan decisions 2–3; closes C2): the hero slot on a fixed place and height (the button
 * changes its text, never its position), an optional decision timer under it, and a row of slots (Майно, Будувати, Обмін,
 * Журнал, Реакції). When it is not your turn the hero slot shows a status instead of a button, same size.
 */
import type { ReactNode } from 'react';

export interface TimerBarProps {
  /** Share of the time still left, 0–1. */
  readonly left: number;
  readonly critical?: boolean;
  /** On a light card instead of the dark dock. */
  readonly light?: boolean;
  readonly testId?: string;
}

/** Clamps a share to 0–1; NaN counts as empty. */
export function share(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

/** Decorative: the seconds are spoken by the button or card that owns the timer. */
export function TimerBar({ left, critical = false, light = false, testId }: TimerBarProps) {
  const cls = ['rl2-tbar', light ? 'light' : '', critical ? 'critical' : '']
    .filter(Boolean)
    .join(' ');
  return (
    <div className={cls} aria-hidden="true" data-testid={testId}>
      <span style={{ width: `${share(left) * 100}%` }} />
    </div>
  );
}

export interface DockSlotProps {
  readonly icon: ReactNode;
  readonly label: string;
  readonly onClick: () => void;
  /** Panel of this slot is open (honey). */
  readonly pressed?: boolean;
  /**
   * Not available now but still tappable, so the caller can say why (grey, aria-disabled). Use `disabled` only when a tap
   * has nothing to explain.
   */
  readonly unavailable?: boolean;
  readonly disabled?: boolean;
  readonly badge?: number;
  /** Spoken with the label when there is a badge, e.g. «3 нових»; the bare count otherwise. */
  readonly badgeLabel?: string;
  /** Desktop key hint, e.g. «T». */
  readonly kbd?: string;
  readonly testId?: string;
}

export function DockSlot({
  icon,
  label,
  onClick,
  pressed,
  unavailable = false,
  disabled = false,
  badge,
  badgeLabel,
  kbd,
  testId,
}: DockSlotProps) {
  const hasBadge = badge !== undefined && badge > 0;
  return (
    <button
      type="button"
      className="rl2-slot"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-disabled={unavailable || undefined}
      aria-label={hasBadge ? `${label}, ${badgeLabel ?? String(badge)}` : undefined}
      aria-keyshortcuts={kbd}
      data-testid={testId}
    >
      <span className="face" aria-hidden="true">
        {icon}
      </span>
      <span className="label">
        {label}
        {kbd !== undefined && <kbd aria-hidden="true">{kbd}</kbd>}
      </span>
      {hasBadge && (
        <span className="rl2-count" aria-hidden="true">
          {badge}
        </span>
      )}
    </button>
  );
}

/** Hero-slot status while another player acts, e.g. portrait + «Хід: Гліб · 0:18». */
export function DockStatus({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div className="rl2-status" role="status" data-testid={testId}>
      {children}
    </div>
  );
}

export interface DockProps {
  /** The one hero button (the design-system context button), or a DockStatus. */
  readonly hero: ReactNode;
  /** Decision timer under the hero, or none. */
  readonly timer?: ReactNode;
  /** DockSlot buttons. */
  readonly slots?: ReactNode;
  /** Name of the slot group, e.g. «Дії». */
  readonly slotsLabel?: string;
  /** Without the dark gradient: inside a panel (desktop right panel, landscape column). */
  readonly flat?: boolean;
  readonly testId?: string;
}

export function Dock({ hero, timer, slots, slotsLabel, flat = false, testId }: DockProps) {
  return (
    <div className={flat ? 'rl2-dock flat' : 'rl2-dock'} data-testid={testId}>
      <div className="hero">
        <div className="main">{hero}</div>
        <div className="timer">{timer}</div>
      </div>
      {slots !== undefined && (
        <div className="slots" role="group" aria-label={slotsLabel}>
          {slots}
        </div>
      )}
    </div>
  );
}
