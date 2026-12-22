/**
 * Dock parts of the match (redesign line E, plan decisions 2–3): the dock slots (Майно, Будувати,
 * Обмін, Журнал, Реакції). The dock itself is the match frame's `.rl2-dock.match-dock` (MatchScreen, match-frame.css):
 * audit r2 H23 removed the unused Dock/DockStatus wrappers instead of keeping a second dock that no screen showed.
 */
import type { ReactNode } from 'react';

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
