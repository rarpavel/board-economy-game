/**
 * Players (#49): avatar = player color + own flag shape, seat number in place of a nick (nicks come with accounts,
 * D31), cash (public, К5), role and «Запас» (m:ss, D179, #66). The player whose turn it is gets `aria-current`.
 */
import { flagSvgPath } from '../board/flags.ts';
import { playerOfSeat, type State } from '../board/model.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { SeatPresence } from './presence.ts';
import { zapasText } from './zapas.ts';

export function PlayerPanel({
  state,
  you,
  zapas = new Map(),
  presence = new Map(),
}: {
  state: State;
  you: number | null;
  /** «Запас» per seat, ms; empty without timers. */
  zapas?: ReadonlyMap<number, number>;
  /** Who plays each seat and who is connected (#67); empty before the first `presence`. */
  presence?: ReadonlyMap<number, SeatPresence>;
}) {
  const { t, locale } = useI18n();
  return (
    <ol className="players" data-testid="players">
      {state.seats.map((s) => {
        const n = playerOfSeat(s.seat);
        const p = presence.get(s.seat);
        return (
          <li
            key={s.seat}
            data-testid="player"
            data-seat={s.seat}
            data-status={s.status}
            data-control={p?.control}
            data-connected={p === undefined ? undefined : String(p.connected)}
            title={
              p?.control === 'substitute'
                ? t('ui.toast.botTakeover.others', { nick: String(n) })
                : undefined
            }
            aria-current={state.turn?.seat === s.seat ? 'step' : undefined}
            className={s.seat === you ? 'you' : undefined}
          >
            <svg className="avatar" viewBox="-1 -1 13 14" width="28" height="28" aria-hidden="true">
              <path d="M1 0V12" className="pole" />
              <path d={flagSvgPath(n)} style={{ fill: `var(--player-${n})` }} className="flag" />
            </svg>
            <span className="nick">{n}</span>
            <span className="cash" data-testid="cash">
              {formatAmount(locale, s.cash)}
            </span>
            {s.role !== null && <span className="role">{t(`role.${s.role}.name`)}</span>}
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
