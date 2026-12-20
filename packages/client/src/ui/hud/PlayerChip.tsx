/**
 * Player capsule v2 (redesign line E, plan decision 5; closes «хто я і чий хід», C3): role portrait in a ring of the player
 * colour, nick, cash with the coin and a sub line (role or status). The own capsule wears the «Ти» tag; the active turn is
 * honey and lifted. `row` is the rail layout (desktop, landscape). Text comes from the caller (texts-v1).
 */
import type { CSSProperties, ReactNode } from 'react';
import { Money } from './Money.tsx';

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

export interface PlayerChipProps {
  readonly player: number;
  readonly nick: string;
  readonly cash: number;
  /** Role name, or a status such as «думає…». */
  readonly sub?: ReactNode;
  readonly portrait?: string | undefined;
  readonly initials?: string;
  /** Own capsule: white frame and the tag. */
  readonly me?: boolean;
  /** Tag text of the own capsule («Ти»). */
  readonly meLabel?: string;
  /** Active turn: honey, lifted. */
  readonly turn?: boolean;
  /** Bankrupt or surrendered: dimmed. */
  readonly out?: boolean;
  readonly bot?: boolean;
  readonly botLabel?: string;
  readonly layout?: 'stack' | 'row';
  /** Extra content of the row layout (group dots). */
  readonly extra?: ReactNode;
  /** Screen reader summary, e.g. «Ти, Причал 3418, готівка 1 800, твій хід». */
  readonly label: string;
  /** Opens the player card; the whole capsule is the 44 pt target. */
  readonly onSelect?: () => void;
  readonly testId?: string;
}

export function PlayerChip({
  player,
  nick,
  cash,
  sub,
  portrait,
  initials,
  me = false,
  meLabel,
  turn = false,
  out = false,
  bot = false,
  botLabel,
  layout = 'stack',
  extra,
  label,
  onSelect,
  testId,
}: PlayerChipProps) {
  const cls = [
    'rl2-pl',
    layout === 'row' ? 'row' : '',
    me ? 'me' : '',
    turn ? 'turn' : '',
    out ? 'out' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const face = <Portrait player={player} src={portrait} initials={initials} bot={bot} />;
  const text = (
    <>
      <span className="nick">{nick}</span>
      {layout === 'stack' && <Money amount={cash} />}
      {sub !== undefined && <span className="sub">{sub}</span>}
    </>
  );
  return (
    <div
      className={cls}
      role="listitem"
      aria-label={onSelect === undefined ? label : undefined}
      aria-current={turn ? 'true' : undefined}
      data-player={player}
      data-testid={testId}
    >
      {me && meLabel !== undefined && (
        <span className="tag" aria-hidden="true">
          {meLabel}
        </span>
      )}
      <span className="body" aria-hidden={onSelect === undefined ? undefined : true}>
        {face}
        {layout === 'row' ? (
          <>
            <span className="who">
              {text}
              {extra}
            </span>
            <Money amount={cash} />
          </>
        ) : (
          text
        )}
      </span>
      {bot && botLabel !== undefined && (
        <span className="bot-badge" aria-hidden="true">
          {botLabel}
        </span>
      )}
      {onSelect !== undefined && (
        <button type="button" className="hit" aria-label={label} onClick={onSelect} />
      )}
    </div>
  );
}
