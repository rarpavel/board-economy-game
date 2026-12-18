/**
 * Decision card (#92 part a, design system PropertyCard / AuctionCard / DebtCard / TradeOffer shell): a card over the bottom of
 * the board (Z1), never a full-screen modal. A group colours the frame and the badge, never a stripe on top (trade dress,
 * spec §14).
 */
import type { ReactNode } from 'react';

export interface DecisionCardProps {
  readonly title: ReactNode;
  readonly meta?: ReactNode;
  /** Group token suffix (`a`…`f`, `infra`) for the frame and badge. */
  readonly group?: string;
  readonly groupLabel?: string;
  readonly children?: ReactNode;
  readonly label?: string;
  readonly testId?: string;
}

/** Frame and badge colour of a group (`a`…`f`, `infra`); none without a group. */
export function groupTone(group: string | undefined): string | undefined {
  if (group === undefined) return undefined;
  return group === 'infra' ? 'var(--infra)' : `var(--group-${group})`;
}

export function DecisionCard({
  title,
  meta,
  group,
  groupLabel,
  children,
  label,
  testId,
}: DecisionCardProps) {
  const tone = groupTone(group);
  return (
    <section
      className="rl-card"
      style={tone === undefined ? undefined : { borderColor: tone }}
      aria-label={label}
      data-testid={testId}
    >
      {tone !== undefined && groupLabel !== undefined && (
        <span className="rl-grp" style={{ background: tone }}>
          {groupLabel}
        </span>
      )}
      <h3>{title}</h3>
      {meta !== undefined && <p className="meta">{meta}</p>}
      {children}
    </section>
  );
}
