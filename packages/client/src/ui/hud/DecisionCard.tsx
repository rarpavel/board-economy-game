/**
 * Decision card v2 (redesign line E, plan decision 3): the one card slot over the dock. A ribbon in the group colour (or a
 * kind tone: teal trade, clay, honey) with a kicker chip, the title, an optional icon and building preview, and the queue
 * position («1 з 3»). The main action of a card lives in the dock's hero button; the card body holds the secondary one
 * (`foot`). Text and icons come from the caller (texts-v1, line A).
 */
import type { CSSProperties, ReactNode } from 'react';

export type CardTone = 'espresso' | 'teal' | 'clay' | 'honey';

export interface CardClose {
  readonly label: string;
  readonly icon: ReactNode;
  readonly onClick: () => void;
}

export interface DecisionCardProps {
  readonly title: ReactNode;
  /** Small chip over the title: type and place, e.g. «Аукціон · Поділля». */
  readonly kicker?: ReactNode | undefined;
  /** Group token suffix (`a`…`f`, `infra`) colours the ribbon; otherwise `tone`. */
  readonly group?: string | undefined;
  readonly tone?: CardTone | undefined;
  readonly icon?: ReactNode | undefined;
  /** Building preview URL. */
  readonly art?: string | undefined;
  /** `lg` breaks the ribbon edge (purchase; the card adds 34 px on top for it), `sm` sits in the ribbon (auction). */
  readonly artSize?: 'lg' | 'sm' | undefined;
  /** Queue position, e.g. «1 з 3»; hidden for a single card. */
  readonly queue?: string | undefined;
  readonly close?: CardClose | undefined;
  /** Decision timer (the match passes a TimerRing). */
  readonly timer?: ReactNode | undefined;
  readonly children?: ReactNode;
  /** Secondary action row at the bottom: a button and an optional note. */
  readonly foot?: ReactNode | undefined;
  readonly footNote?: ReactNode | undefined;
  /** Accessible name of the card region. */
  readonly label: string;
  readonly testId?: string | undefined;
  /** Extra classes on the card root, e.g. a screen's own hooks (`buy-card`, `auction-card`). */
  readonly className?: string | undefined;
}

/** Ribbon colours of a group (`a`…`f`, `infra`): base and a lighter top. */
export function groupRibbon(group: string): CSSProperties {
  const base = group === 'infra' ? 'var(--infra)' : `var(--group-${group})`;
  return {
    '--tone': base,
    '--tone-hi': `color-mix(in srgb, ${base} 92%, var(--card))`,
  } as CSSProperties;
}

export function CardArt({ src, size = 'lg' }: { src: string; size?: 'lg' | 'sm' }) {
  return (
    <span className={size === 'sm' ? 'rl2-thumb sm' : 'rl2-thumb'} aria-hidden="true">
      <img src={src} alt="" draggable={false} />
    </span>
  );
}

export function DecisionCard({
  title,
  kicker,
  group,
  tone = 'espresso',
  icon,
  art,
  artSize = 'lg',
  queue,
  close,
  timer,
  children,
  foot,
  footNote,
  label,
  testId,
  className,
}: DecisionCardProps) {
  const big = art !== undefined && artSize === 'lg';
  const ribCls = [
    'rib',
    group === undefined && tone !== 'espresso' ? tone : '',
    big ? 'with-art' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <section
      className={[big ? 'rl2-card has-art' : 'rl2-card', className].filter(Boolean).join(' ')}
      aria-label={label}
      data-testid={testId}
    >
      <div className={ribCls} style={group === undefined ? undefined : groupRibbon(group)}>
        {icon !== undefined && (
          <span className="icon" aria-hidden="true">
            {icon}
          </span>
        )}
        <div className="heading">
          {kicker !== undefined && <span className="kicker">{kicker}</span>}
          <h3>{title}</h3>
        </div>
        {art !== undefined && artSize === 'sm' && <CardArt src={art} size="sm" />}
        {queue !== undefined && <span className="queue">{queue}</span>}
        {close !== undefined && (
          <button type="button" className="close" aria-label={close.label} onClick={close.onClick}>
            {close.icon}
          </button>
        )}
      </div>
      {big && <CardArt src={art} />}
      <div className="body">
        {children}
        {timer}
        {(foot !== undefined || footNote !== undefined) && (
          <div className="foot">
            {foot}
            {footNote !== undefined && <span className="note">{footNote}</span>}
          </div>
        )}
      </div>
    </section>
  );
}
