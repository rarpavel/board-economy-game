/**
 * Players (#49; design system PlayerBar, issue 92 part b): avatar = player color + own flag shape, the seat's name
 * (round-2 audit H7: the nick the room sent, «Бот N» for a bot; `seatNames.ts`), cash (public, К5), role and «Запас»
 * (m:ss, D179, #66). The player whose turn it is gets `aria-current`.
 * Compact (phones, D207 / issue 105): the row shows avatar and cash; every avatar is a button, and the open one shows the
 * role and «Запас» («Запас» по тапу). UI redesign M3: the own chip wears «Ти», and the open chip's role, «Запас» and
 * menu are a card under it (`.player-more`) instead of widening the row; a tap elsewhere or Esc closes it.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Appearance, ReactionId } from '@rollisle/protocol';
import type { SkinManifest } from '@rollisle/skins';
import { useSkinArtUrl } from '../skin/SkinArt.tsx';
import { FrameRing, WornTitle } from '../profile/Worn.tsx';
import { playerOfSeat, type State } from '../board/model.ts';
import { EMOJI_ICONS, isEmoji, reactionText } from '../reactions/reactions.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { useSeatColour } from './seatColours.ts';
import { useSeatName } from './seatNames.ts';
import { formatAmount } from '../i18n/i18n.ts';
import type { SeatPresence } from './presence.ts';
import { Avatar } from '../ui/index.ts';
import { Icon } from '../ui/icon/index.ts';
import type { RoomSession } from '../net/session.ts';
import { useZapasLive } from './useZapasLive.ts';
import { zapasText } from './zapas.ts';
import { CashCounter } from './CashCounter.tsx';
import type { MoneyFeed } from './moneyFeed.ts';
import type { MotionMode } from '../motion/timing.ts';
import { thinks } from './turnCue.ts';

/** The expert bot's character (spec §25 З901), as the room's `botStyles` names it. */
type BotStyle = RoomSession['botStyles'][number]['style'];
const NO_STYLES: ReadonlyMap<number, BotStyle> = new Map();

/** A stable empty default, so the live «Запас» hook does not recompute every render. */
const NO_ZAPAS: ReadonlyMap<number, number> = new Map();

export function PlayerPanel({
  state,
  you,
  zapas: zapasPool = NO_ZAPAS,
  zapasRun = null,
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
  left: leftSeats,
  skin = null,
  onTrade,
  holdings,
  botStyles = NO_STYLES,
}: {
  state: State;
  you: number | null;
  /** «Запас» per seat, ms; empty without timers. */
  zapas?: ReadonlyMap<number, number>;
  /** Scenario audit group 3 H3: whose «Запас» runs down now; that seat's value counts down here. */
  zapasRun?: RoomSession['zapasRun'];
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
  /** «Реванш разом» (D19): from half of the match clock (spec З35) every bot seat's menu offers the rematch link instead. */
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
  /** Scenario audit r2 group 2 H-2: seats left with «Вийти» (D243): «вихід» on the chip, not «без зв'язку». */
  left?: ReadonlySet<number>;
  /** Round-2 audit H7 (u1 H6): the room's pack, for the role's portrait on each avatar. */
  skin?: SkinManifest | null;
  /** Round-2 audit (u4 M5): the player card of another active seat opens a trade draft to it. */
  onTrade?: (seat: number) => void;
  /** Round-2 audit (u2 L6): how many properties each seat owns, for the player card of another seat. */
  holdings?: ReadonlyMap<number, number>;
  /** Spec §25 З901: the character of each expert bot. */
  botStyles?: ReadonlyMap<number, BotStyle>;
}) {
  const zapas = useZapasLive(zapasPool, zapasRun);
  const { t, locale } = useI18n();
  const seatName = useSeatName();
  const [menu, setMenu] = useState<number | null>(null);
  const list = useRef<HTMLOListElement>(null);
  // M3: the compact chip's card lies over the board; a tap elsewhere or Esc closes it.
  useEffect(() => {
    if (!compact || menu === null) return;
    const away = (e: PointerEvent): void => {
      const open = list.current?.querySelector(`[data-seat="${menu}"]`);
      if (open != null && e.target instanceof Node && !open.contains(e.target)) setMenu(null);
    };
    const esc = (e: KeyboardEvent): void => {
      // A dialog or the sheet over the chip takes its own Esc.
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]') !== null) return;
      const open = list.current?.querySelector<HTMLElement>(`[data-seat="${menu}"]`);
      const back = open?.contains(document.activeElement) === true;
      setMenu(null);
      if (back) open?.querySelector<HTMLElement>('.avatar-menu')?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [compact, menu]);
  // Scenario audit r1 group 2 H4: the open card of a chip near an edge could run past the screen on a phone (its
  // nick and buttons cut off); it is shifted back inside with a margin, after layout and on resize.
  useLayoutEffect(() => {
    if (!compact || menu === null) return;
    const card = list.current?.querySelector<HTMLElement>(`[data-seat="${menu}"] > .player-more`);
    if (card == null) return;
    const fit = (): void => {
      card.style.removeProperty('--more-shift');
      const r = card.getBoundingClientRect();
      const margin = 8;
      const width = document.documentElement.clientWidth;
      let shift = 0;
      if (r.left < margin) shift = margin - r.left;
      else if (r.right > width - margin)
        shift = Math.max(margin - r.left, width - margin - r.right);
      if (shift !== 0) card.style.setProperty('--more-shift', `${Math.round(shift)}px`);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => {
      window.removeEventListener('resize', fit);
      card.style.removeProperty('--more-shift');
    };
  }, [compact, menu]);
  return (
    <ol className="players" data-testid="players" ref={list}>
      {state.seats.map((s) => {
        const who = seatName(s.seat);
        const p = presence.get(s.seat);
        const bubble = bubbles.get(s.seat);
        const call = onCallFriend !== undefined && callable.has(s.seat);
        const together = onRematchTogether !== undefined && p?.control === 'bot';
        const card = s.seat !== you ? (person?.(s.seat) ?? null) : null;
        const worn = appearance.get(s.seat);
        const botThinks = thinking === s.seat && s.seat !== you && thinks(p?.control);
        // Scenario audit r2 group 2 H-1: a person who thinks past the turn's time spends «Запас»; every screen, the
        // phone chip too, shows it running down, so the wait does not look like a frozen game.
        const left = zapas.get(s.seat);
        const zapasRuns =
          s.seat !== you &&
          p?.control === 'human' &&
          zapasRun?.seat === s.seat &&
          left !== undefined &&
          left > 0 &&
          left < (zapasPool.get(s.seat) ?? 0);
        const thinkingHere = botThinks || zapasRuns;
        const hasMenu =
          compact ||
          (s.seat !== you && (onToggleMute !== undefined || call || together || card !== null));
        const face = (
          <>
            {hasMenu ? (
              <button
                type="button"
                className="avatar-menu"
                aria-label={
                  compact && s.role !== null
                    ? // M3 (plan C3): who the chip is, said like the «Ти» tag shows it.
                      s.seat === you
                      ? t('ui.hud.chipYouA11y', {
                          'role.name': t(`role.${s.role}.name`),
                          amount: formatAmount(locale, s.cash),
                        })
                      : t('ui.hud.chipA11y', {
                          nick: who,
                          'role.name': t(`role.${s.role}.name`),
                          amount: formatAmount(locale, s.cash),
                        })
                    : // З770, WCAG 2.5.3: until a role is picked the avatar shows the seat's number.
                      s.role === null
                      ? `${who} · ${playerOfSeat(s.seat)}`
                      : who
                }
                aria-expanded={menu === s.seat}
                onClick={() => setMenu(menu === s.seat ? null : s.seat)}
              >
                <FrameRing frame={worn?.frame}>
                  <SeatAvatar seat={s.seat} role={s.role} skin={skin} />
                </FrameRing>
              </button>
            ) : (
              <FrameRing frame={worn?.frame}>
                <SeatAvatar seat={s.seat} role={s.role} skin={skin} />
              </FrameRing>
            )}
          </>
        );
        const menuItems = (
          <>
            {menu === s.seat && <WornTitle id={worn?.title} />}
            {menu === s.seat && p?.control === 'bot' && botStyles.has(s.seat) && (
              // Spec §25 З901: how this expert bot plays.
              <span className="bot-style" data-testid="bot-style">
                {t(`ui.player.botStyle.${botStyles.get(s.seat) as BotStyle}`)}
              </span>
            )}
            {menu === s.seat && s.seat !== you && holdings !== undefined && (
              // Round-2 audit (u2 L6, u4 M5): what the player owns, and a trade with them.
              <span className="holdings-count" data-testid="player-holdings">
                {t('ui.player.holdings', { n: holdings.get(s.seat) ?? 0 })}
              </span>
            )}
            {menu === s.seat &&
              s.seat !== you &&
              onTrade !== undefined &&
              s.status === 'active' && (
                <button
                  type="button"
                  className="rl-btn2 trade-with"
                  data-testid="player-trade"
                  onClick={() => {
                    onTrade(s.seat);
                    setMenu(null);
                  }}
                >
                  {t('ui.trade.open')}
                </button>
              )}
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
              <p className="call-friend-note">{t('ui.call.closed')}</p>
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
          </>
        );
        const marks = (
          <>
            {muted.has(s.seat) && (
              <span className="muted-mark" role="img" aria-label={t('ui.react.muted')}>
                <Icon name="mute" size={16} />
              </span>
            )}
            {bubble !== undefined && (
              <span className="reaction-bubble" data-testid="reaction-bubble">
                {isEmoji(bubble) ? (
                  <Icon name={EMOJI_ICONS[bubble]} size={22} label={reactionText(bubble, t)} />
                ) : (
                  reactionText(bubble, t)
                )}
              </span>
            )}
          </>
        );
        const nickText = (
          <>
            {/* Scenario audit r5 g4 L-2: on the desktop row the name opens the player card too (the avatar is the
                button for the keyboard and screen readers). */}
            <span
              className={hasMenu && !compact ? 'nick nick-opens' : 'nick'}
              title={who}
              data-testid="player-nick"
              onClick={
                hasMenu && !compact ? () => setMenu(menu === s.seat ? null : s.seat) : undefined
              }
            >
              {who}
            </span>
          </>
        );
        const roleText = (
          <>{s.role !== null && <span className="role">{t(`role.${s.role}.name`)}</span>}</>
        );
        // Scenario audit r1 group 3 M2: the others read why a seat waits, on the chip itself (a title is not
        // shown on a phone): «без зв'язку» while it is away, «грає бот» once the substitute plays it.
        // Scenario audit r2 group 2 H-2: a seat out of the game (surrendered, bankrupt) waits for nobody: no mark.
        const away =
          s.seat === you || p === undefined || s.status !== 'active'
            ? null
            : leftSeats?.has(s.seat) === true
              ? t('ui.hud.left')
              : p.control === 'substitute'
                ? t('ui.hud.botPlays')
                : p.control === 'human' && !p.connected
                  ? t('ui.hud.offline')
                  : null;
        const thinkingText = (
          <>
            {away !== null && (
              <span className="thinking away" data-testid="away">
                {away}
              </span>
            )}
            {/* Postponed Low (scenario audit r5 group 2 L-14, З422): a seat out of the game says so on its chip,
                not only with a zero; it still waits for nobody, so it is not an «away» mark. */}
            {s.seat !== you && s.status !== 'active' && (
              <span className="thinking away" data-testid="out">
                {t('ui.hud.out')}
              </span>
            )}
            {away === null && thinkingHere && (
              <span
                className={zapasRuns ? 'thinking zapas-run' : 'thinking'}
                data-testid="thinking"
              >
                {zapasRuns
                  ? t('ui.hud.thinkingZapas', { time: zapasText(left) })
                  : t('ui.hud.thinking')}
              </span>
            )}
          </>
        );
        const slowText = (
          <>
            {slow.has(s.seat) && (
              // D209: personal ×2 timers (screen reader or «План»), shown to everyone.
              <span className="role" data-testid="slow">
                {t('ui.a11y.slow')}
              </span>
            )}
          </>
        );
        const zapasText_ = (
          <>
            {zapas.has(s.seat) && (
              <span className="zapas" data-testid="zapas">
                {/* M3, round-2 audit u4 M8: the time says what it is, on the desktop row too. */}
                {t('ui.plan.zapas', { time: zapasText(zapas.get(s.seat) ?? 0) })}
              </span>
            )}
          </>
        );
        return (
          <li
            key={s.seat}
            data-testid="player"
            data-seat={s.seat}
            data-status={s.status}
            data-control={p?.control}
            data-connected={p === undefined ? undefined : String(p.connected)}
            data-thinking={thinkingHere ? 'true' : undefined}
            data-away={away === null ? undefined : 'true'}
            title={
              s.status !== 'active'
                ? undefined
                : leftSeats?.has(s.seat) === true
                  ? t('ui.hud.leftToast', { nick: who })
                  : p?.control === 'substitute'
                    ? t('ui.toast.botTakeover.others', { nick: who })
                    : undefined
            }
            aria-current={state.turn?.seat === s.seat ? 'step' : undefined}
            className={s.seat === you ? 'you' : undefined}
            data-open={menu === s.seat ? 'true' : undefined}
          >
            {compact ? (
              <>
                {s.seat === you && (
                  // UI redesign M3 (plan C3): the own chip says «Ти».
                  <span className="you-tag" aria-hidden="true">
                    {t('ui.hud.you')}
                  </span>
                )}
                {face}
                {marks}
                <CashCounter seat={s.seat} cash={s.cash} feed={moneyFeed} mode={mode} wake={wake} />
                {thinkingText}
                {slowText}
                {/* M3 (plan H16): the role, «Запас» and the menu open as a card under the chip, not in the row. */}
                <div className="player-more" data-testid="player-more">
                  {nickText}
                  {roleText}
                  {zapasText_}
                  {menuItems}
                </div>
              </>
            ) : (
              <>
                {face}
                {s.seat === you && (
                  // M4b: the desktop row says «Ти» too (after the avatar, which the grid places first).
                  <span className="you-tag" aria-hidden="true">
                    {t('ui.hud.you')}
                  </span>
                )}
                {menuItems}
                {marks}
                {nickText}
                <CashCounter seat={s.seat} cash={s.cash} feed={moneyFeed} mode={mode} wake={wake} />
                {roleText}
                {thinkingText}
                {slowText}
                {zapasText_}
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Round-2 audit H7 (u1 H6): the face is the role's character from the pack, the one the role pick showed; the seat
 * number (the pawn's flag) until a role is picked or the portrait loads.
 */
function SeatAvatar({
  seat,
  role,
  skin,
}: {
  seat: number;
  role: State['seats'][number]['role'];
  skin: SkinManifest | null;
}) {
  const src = useSkinArtUrl(role === null ? undefined : skin?.roles[role]?.portrait);
  const colour = useSeatColour()(seat);
  return <Avatar player={colour} initials={String(playerOfSeat(seat))} src={src} />;
}
