/**
 * Avatar with the turn timer ring (honey-ink, danger when critical) and the owner flag badge, and the player chip of the
 * player bar: avatar, nick, cash (#92 part a, design system PlayerBar). Owner = colour + flag shape (D170); bot substitute =
 * dimmed face with a «БОТ» badge. Text on light player colours uses player-N-on.
 */
import { FLAG_SHAPES } from '../board/flags.ts';

const SIZE = 44;
const R = 20.25;
const C = 2 * Math.PI * R;

export function FlagIcon({ player, size = 14 }: { player: number; size?: number }) {
  const shape = FLAG_SHAPES[player] ?? FLAG_SHAPES[1] ?? [];
  return (
    <svg width={size} height={size} viewBox="0 -1 11 12" aria-hidden="true">
      <path d="M1 0V11" stroke="var(--ink)" strokeWidth="1.2" />
      <path
        d={`M${shape.map((p) => `${p.x} ${p.y}`).join(' L')} Z`}
        fill={`var(--player-${player})`}
        stroke="var(--ink)"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export interface AvatarProps {
  /** Player number 1–5 (colour and flag). */
  readonly player: number;
  /** Initials on the face. */
  readonly initials: string;
  /** Turn timer: share still left 0–1, or null without a running timer. */
  readonly timer?: number | null;
  readonly critical?: boolean;
  readonly bot?: boolean;
  readonly botLabel?: string;
  /** Round-2 audit H7: the portrait on the face (the role's character from the pack); the initials until it loads. */
  readonly src?: string | undefined;
}

export function Avatar({
  player,
  initials,
  timer = null,
  critical = false,
  bot = false,
  botLabel,
  src,
}: AvatarProps) {
  const c = SIZE / 2;
  return (
    <span className={`rl-av${bot ? ' bot' : ''}`}>
      <svg
        className="ring"
        width={SIZE}
        height={SIZE}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        aria-hidden="true"
      >
        <circle cx={c} cy={c} r={R} fill="none" stroke="var(--surface-2)" strokeWidth="3.5" />
        {timer !== null && (
          <circle
            cx={c}
            cy={c}
            r={R}
            fill="none"
            stroke={critical ? 'var(--danger)' : 'var(--honey-ink)'}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={`${C * Math.min(1, Math.max(0, timer))} ${C}`}
            transform={`rotate(-90 ${c} ${c})`}
          />
        )}
      </svg>
      <span
        className="face"
        style={{ background: `var(--player-${player})`, color: `var(--player-${player}-on)` }}
      >
        {src === undefined ? initials : <img src={src} alt="" draggable={false} />}
      </span>
      {bot && botLabel !== undefined && <span className="bot-badge">{botLabel}</span>}
      <span className="rl-flagbadge">
        <FlagIcon player={player} />
      </span>
    </span>
  );
}

export interface PlayerChipProps extends AvatarProps {
  readonly nick: string;
  /** Cash as shown, or the critical seconds. */
  readonly value: string;
  readonly active?: boolean;
  /** Screen reader summary, e.g. «Гліб, готівка 1 940». */
  readonly label: string;
}

export function PlayerChip({ nick, value, active = false, label, ...avatar }: PlayerChipProps) {
  return (
    <div className={`rl-pl${active ? ' active' : ''}`} role="listitem" aria-label={label}>
      <Avatar {...avatar} />
      <span className="nick">{nick}</span>
      <span className={avatar.critical === true ? 'rl-crit num' : 'cash num'}>{value}</span>
    </div>
  );
}
