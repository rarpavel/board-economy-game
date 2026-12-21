/**
 * Players (#49; design system PlayerBar, issue 92 part b): avatar = player color + own flag shape, seat number in place of a nick (nicks come with accounts,
 * D31), cash (public, К5), role and «Запас» (m:ss, D179, #66). The player whose turn it is gets `aria-current`.
 * Compact (phones, D207 / issue 105): the row shows avatar and cash; every avatar is a button, and the open one shows the
 * role and «Запас» («Запас» по тапу).
 */
import { useState, type ReactNode } from 'react';
import type { Appearance, ReactionId } from '@rollisle/protocol';
import { FrameRing, WornTitle } from '../profile/Worn.tsx';
import { playerOfSeat, type State } from '../board/model.ts';
import { reactionText } from '../reactions/reactions.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { SeatPresence } from './presence.ts';
import { Avatar } from '../ui/index.ts';
import { zapasText } from './zapas.ts';
import { CashCounter } from './CashCounter.tsx';
import type { MoneyFeed } from './moneyFeed.ts';
import type { MotionMode } from '../motion/timing.ts';
import { thinks } from './turnCue.ts';

export function PlayerPanel({
  state,
  you,
  zapas = new Map(),
  presence = new Map(),
  slow = new Set(),
  bubbles = new Map(),
  muted = new Set(),
  onToggleMute,
  callable = new Set(),
  onCallFriend,
  onRematchTogether,
  person,
  appearance = new Map(),
  compact = false,
  moneyFeed,
  mode = 'none',
  wake,
  thinking = null,
}: {
  state: State;
  you: number | null;
  /** «Запас» per seat, ms; empty without timers. */
  zapas?: ReadonlyMap<number, number>;
  /** Who plays each seat and who is connected (#67); empty before the first `presence`. */
  presence?: ReadonlyMap<number, SeatPresence>;
  /** D209: seats with personal ×2 timers, marked «Таймери ×2» for everyone. */
  slow?: ReadonlySet<number>;
  /** issue 101: the reaction shown at each seat's avatar now. */
  bubbles?: ReadonlyMap<number, ReactionId>;
  /** issue 101: seats whose reactions this device hides. */
  muted?: ReadonlySet<number>;
  /** issue 101 decision 3: the avatar menu of another seat mutes or unmutes it. */
  onToggleMute?: (seat: number) => void;
  /** issue 99 «Покликати друга»: bot seats whose avatar menu offers a link for a friend. */
  callable?: ReadonlySet<number>;
  onCallFriend?: (seat: number) => void;
  /** «Реванш разом» (D19): after round 3 every bot seat's menu offers the rematch link instead. */
  onRematchTogether?: () => void;
  /** Issue 110 decision 9: «Додати в друзі», «Заблокувати», «Поскаржитися» of a seat the room named; null otherwise. */
  person?: (seat: number) => ReactNode;
  /** Issue 112 decision 5: what each seat wears; the frame rings the avatar, the title shows only on the player card. */
  appearance?: ReadonlyMap<number, Appearance>;
  /** D207: the phone row of avatar and cash, role and «Запас» on a tap of the avatar (own seat too). */
  compact?: boolean;
  /** Redesign G1: landings of the board's coins on each seat's cash. */
  moneyFeed?: MoneyFeed;
  /** Redesign G1: how the cash counts («Без анімацій» by default: it shows at once). */
  mode?: MotionMode;
  /** Redesign G1: starts the motion clock's frames for the count; without it the cash shows at once. */
  wake?: () => boolean;
  /**
   * UI redesign G2: the seat whose turn is playing on the board, when it is not the viewer's. A bot there (or a bot
   * standing in) shows «думає…» and `data-thinking`.
   */
  thinking?: number | null;
}) {
  const { t } = useI18n();
  const [menu, setMenu] = useState<number | null>(null);
  return (
    <ol className="players" data-testid="players">
      {state.seats.map((s) => {
        const n = playerOfSeat(s.seat);
        const p = presence.get(s.seat);
        const bubble = bubbles.get(s.seat);
        const call = onCallFriend !== undefined && callable.has(s.seat);
        const together = onRematchTogether !== undefined && p?.control === 'bot';
        const card = s.seat !== you ? (person?.(s.seat) ?? null) : null;
        const worn = appearance.get(s.seat);
        const thinkingHere = thinking === s.seat && s.seat !== you && thinks(p?.control);
        const hasMenu =
          compact ||
          (s.seat !== you && (onToggleMute !== undefined || call || together || card !== null));
        return (
          <li
            key={s.seat}
            data-testid="player"
            data-seat={s.seat}
            data-status={s.status}
            data-control={p?.control}
            data-connected={p === undefined ? undefined : String(p.connected)}
            data-thinking={thinkingHere ? 'true' : undefined}
            title={
              p?.control === 'substitute'
                ? t('ui.toast.botTakeover.others', { nick: String(n) })
                : undefined
            }
            aria-current={state.turn?.seat === s.seat ? 'step' : undefined}
            className={s.seat === you ? 'you' : undefined}
            data-open={menu === s.seat ? 'true' : undefined}
          >
            {hasMenu ? (
              <button
                type="button"
                className="avatar-menu"
                aria-label={t('ui.react.player', { nick: String(n) })}
                aria-expanded={menu === s.seat}
                onClick={() => setMenu(menu === s.seat ? null : s.seat)}
              >
                <FrameRing frame={worn?.frame}>
                  <Avatar player={n} initials={String(n)} />
                </FrameRing>
              </button>
            ) : (
              <FrameRing frame={worn?.frame}>
                <Avatar player={n} initials={String(n)} />
              </FrameRing>
            )}
            {menu === s.seat && <WornTitle id={worn?.title} />}
            {menu === s.seat && onToggleMute !== undefined && s.seat !== you && (
              <button
                type="button"
                className="rl-btn2 mute-toggle"
                onClick={() => {
                  onToggleMute(s.seat);
                  setMenu(null);
                }}
              >
                {t(muted.has(s.seat) ? 'ui.react.unmute' : 'ui.react.mute')}
              </button>
            )}
            {menu === s.seat && call && (
              <button
                type="button"
                className="rl-btn2 call-friend"
                data-testid="call-friend"
                onClick={() => {
                  onCallFriend?.(s.seat);
                  setMenu(null);
                }}
              >
                {t('ui.call.button')}
              </button>
            )}
            {menu === s.seat && together && (
              <button
                type="button"
                className="rl-btn2 call-friend"
                data-testid="rematch-together"
                onClick={() => {
                  onRematchTogether?.();
                  setMenu(null);
                }}
              >
                {t('ui.rematchTogether.button')}
              </button>
            )}
            {menu === s.seat && card}
            {muted.has(s.seat) && (
              <span className="muted-mark" role="img" aria-label={t('ui.react.muted')}>
                🔇
              </span>
            )}
            {bubble !== undefined && (
              <span className="reaction-bubble" data-testid="reaction-bubble">
                {reactionText(bubble, t)}
              </span>
            )}
            <span className="nick" title={String(n)}>
              {n}
            </span>
            <CashCounter seat={s.seat} cash={s.cash} feed={moneyFeed} mode={mode} wake={wake} />
            {s.role !== null && <span className="role">{t(`role.${s.role}.name`)}</span>}
            {thinkingHere && (
              <span className="thinking" data-testid="thinking">
                {t('ui.hud.thinking')}
              </span>
            )}
            {slow.has(s.seat) && (
              // D209: personal ×2 timers (screen reader or «План»), shown to everyone.
              <span className="role" data-testid="slow">
                {t('ui.a11y.slow')}
              </span>
            )}
            {zapas.has(s.seat) && (
              <span className="zapas" data-testid="zapas">
                {zapasText(zapas.get(s.seat) ?? 0)}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
