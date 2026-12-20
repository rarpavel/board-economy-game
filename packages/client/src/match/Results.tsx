/**
 * Results (ux-spec-v2 §6.10, #56): places by capital with its parts and the gap to the leader, «Реванш» with the
 * count «2 з 3 готові · 0:14» (#93 decision 4, C19), and the way back to the hub. The capital counts up component
 * by component (#88, C15); in «Без анімацій» this is the table the final animation ends on, shown at once.
 */
import { playerOfSeat, type Config, type State } from '../board/model.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { useEffect, useState, type ReactNode } from 'react';
import type { Appearance, ServerMessage } from '@rollisle/protocol';
import { WornTitle } from '../profile/Worn.tsx';
import { audio } from '../audio/engine.ts';
import { resultCue } from '../audio/cues.ts';
import { useCountUp } from '../motion/countUp.ts';
import type { MotionMode } from '../motion/timing.ts';
import { resultRows } from './results.ts';
import { recordMatchEnd } from '../onboarding/remind.ts';
import type { WhyLines } from './why.ts';

/** «Перша гра» results (#95 decision 7, D67, D68). */
export interface FirstGameResults {
  /** «Зіграти з друзями»: the hub with «З друзями» as the last choice. */
  readonly onFriends: () => void;
  /** «Нова гра» after a bankruptcy: another solo match of the same shape. */
  readonly onNewGame: () => void;
  /** «Чому так сталося» lines, shown only to a bankrupt player; null without a debt snapshot (a reload). */
  readonly why: WhyLines | null;
  /** A cell's name for the biggest payment line. */
  readonly cellLabel: (cell: number) => string;
}

export interface ResultsProps {
  readonly state: State;
  readonly config: Config;
  readonly you: number | null;
  readonly onLeave: () => void;
  /** Starts the frame source the count-up runs on (the board ticker). */
  readonly wake?: () => boolean;
  readonly mode?: MotionMode;
  /** The newest rematch count; null until the first vote. */
  readonly rematch?: Extract<ServerMessage, { type: 'rematch' }> | null;
  /** Sends the vote; without it (spectators, tests) there is no «Реванш». */
  readonly onRematch?: () => void;
  readonly firstGame?: FirstGameResults | null;
  /** Issue 110 decision 9: «Додати в друзі», «Заблокувати», «Поскаржитися» of a seat the room named; null otherwise. */
  readonly person?: (seat: number) => ReactNode;
  /** «Реванш разом» (D19): a link that seats a friend in the rematch; without it there is no button. */
  readonly onRematchTogether?: () => void;
  /** Issue 120 decision 3: the push card after a match with a friend, under the players. */
  readonly aside?: ReactNode;
  /** Issue 115 decision 7: this seat's league points («Ліга: +N»); null or absent = no line. */
  readonly league?: number | null;
  /** D9: the money the viewer's role gave it («Роль: +N»); null or absent = no line. */
  readonly roleGain?: number | null;
  /** Issue 112 decision 5: what each seat wears; the title shows under the player in its row. */
  readonly appearance?: ReadonlyMap<number, Appearance>;
}

/** Whole seconds left of the rematch window, counted from when the count arrived. */
function useSecondsLeft(msLeft: number | null): number | null {
  const [sec, setSec] = useState<number | null>(null);
  useEffect(() => {
    if (msLeft === null) {
      setSec(null);
      return;
    }
    const deadline = Date.now() + msLeft;
    const tick = (): void => setSec(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [msLeft]);
  return sec;
}

const NO_FRAMES = (): boolean => false;
/** How long a vote waits for the room's count before the button frees again. */
const VOTE_ANSWER_MS = 3000;

export function Results({
  state,
  config,
  you,
  onLeave,
  wake = NO_FRAMES,
  mode = 'normal',
  rematch = null,
  onRematch,
  firstGame = null,
  person,
  onRematchTogether,
  aside,
  league = null,
  roleGain = null,
  appearance,
}: ResultsProps) {
  const { t, locale } = useI18n();
  const amount = (n: number): string => formatAmount(locale, n);
  const rows = resultRows(state, config);
  const cards = rows
    .filter((r) => r.seat !== you)
    .map((r) => ({ seat: r.seat, card: person?.(r.seat) ?? null }))
    .filter((c) => c.card !== null);
  const place = rows.find((r) => r.seat === you)?.place ?? null;
  const bankrupt = state.seats.some((s) => s.seat === you && s.status === 'bankrupt');
  useEffect(() => {
    // Once per results screen: first place wins, any other place loses; spectators hear nothing.
    const cue = resultCue(place);
    if (cue !== null) audio().play(cue);
    // #94 «Нагадаємо»: a player's finished match restarts the 14-day count.
    if (place !== null) recordMatchEnd(localStorage, Date.now());
  }, [place]);
  const [voted, setVoted] = useState(false);
  const counted = you !== null && rematch !== null && rematch.ready.some((seat) => seat === you);
  // A vote the room did not count (refused, or the socket was gone) frees the button again.
  useEffect(() => {
    if (!voted || counted) return;
    const id = window.setTimeout(() => setVoted(false), VOTE_ANSWER_MS);
    return () => window.clearTimeout(id);
  }, [voted, counted]);
  const sec = useSecondsLeft(rematch?.msLeft ?? null);
  const ready = voted || counted;
  const closed = sec === 0;
  const shown = useCountUp(
    rows.map((r) => [r.capital.cash, r.capital.holdings, r.capital.levels, r.capital.pass]),
    mode,
    wake,
  );
  return (
    <section className="results" data-testid="results" aria-labelledby="results-title">
      {/* Issue 105: six columns are wider than a phone; the table scrolls in its own box, not the page (WCAG 1.4.10). */}
      <div className="results-table" tabIndex={0} role="group" aria-labelledby="results-title">
        <table>
          <caption id="results-title">{t('ui.results.capital')}</caption>
          <thead>
            <tr>
              <th scope="col" />
              <th scope="col">{t('ui.results.capital')}</th>
              <th scope="col">{t('ui.results.cash')}</th>
              <th scope="col">{t('ui.results.holdings')}</th>
              <th scope="col">{t('ui.results.levels')}</th>
              <th scope="col">{t('term.pass')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const [cash = 0, holdings = 0, levels = 0, pass = 0] = shown[i] ?? [];
              return (
                <tr
                  key={r.seat}
                  data-testid="result-row"
                  data-place={r.place}
                  aria-current={r.seat === you ? 'true' : undefined}
                >
                  <th scope="row">
                    {playerOfSeat(r.seat)} ·{' '}
                    {r.gap === 0
                      ? t('ui.results.leader', { place: String(r.place) })
                      : t('ui.results.place', { place: String(r.place), amount: amount(r.gap) })}
                    <WornTitle id={appearance?.get(r.seat)?.title} />
                  </th>
                  <td>{amount(cash + holdings + levels + pass)}</td>
                  <td>{amount(cash)}</td>
                  <td>{amount(holdings)}</td>
                  <td>{amount(levels)}</td>
                  <td>{amount(pass)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {roleGain !== null && (
        <p role="status" className="results-league" data-testid="results-role">
          {t('ui.results.role', { amount: amount(roleGain) })}
        </p>
      )}
      {league !== null && (
        <p role="status" className="results-league" data-testid="results-league">
          {t('ui.results.league', { points: String(league) })}
        </p>
      )}
      {cards.length > 0 && (
        <ul className="results-people" data-testid="results-people">
          {cards.map(({ seat, card }) => (
            <li key={seat}>{card}</li>
          ))}
        </ul>
      )}
      {aside}
      {firstGame !== null && bankrupt && firstGame.why !== null && (
        <section className="rl-card why" data-testid="why" aria-labelledby="why-title">
          <h2 id="why-title">{t('ui.why.title')}</h2>
          {firstGame.why.payment !== null && (
            <p>
              {t('ui.why.payment', {
                amount: amount(firstGame.why.payment.amount),
                cell: firstGame.cellLabel(firstGame.why.payment.cell),
                nick: String(playerOfSeat(firstGame.why.payment.owner)),
              })}
            </p>
          )}
          <p>
            {t('ui.why.cash', {
              cash: amount(firstGame.why.cash),
              assets: amount(firstGame.why.assets),
            })}
          </p>
          <p>
            {t(`ui.why.tip.${firstGame.why.tip}`, {
              'rules.groupRentMult': config.groupRentMultiplier,
            })}
          </p>
        </section>
      )}
      {firstGame !== null ? (
        <div className="results-actions">
          {bankrupt && (
            <button
              type="button"
              className="primary"
              data-testid="new-game"
              onClick={firstGame.onNewGame}
            >
              {t('ui.results.newGame')}
            </button>
          )}
          <button
            type="button"
            className={bankrupt ? undefined : 'primary'}
            data-testid="play-friends"
            onClick={firstGame.onFriends}
          >
            {t('ui.results.friends')}
          </button>
          {!bankrupt && (
            <button type="button" onClick={onLeave}>
              {t('ui.room.toHub')}
            </button>
          )}
        </div>
      ) : (
        <div className="results-actions">
          {you !== null && onRematch !== undefined && (
            <button
              type="button"
              className="primary"
              data-testid="rematch"
              aria-disabled={ready || closed}
              aria-pressed={ready}
              onClick={() => {
                if (ready || closed) return;
                setVoted(true);
                onRematch();
              }}
            >
              {t('ui.results.rematch')}
            </button>
          )}
          {rematch !== null && sec !== null && !closed && (
            <p role="status" data-testid="rematch-count">
              {t('ui.results.rematchCount', {
                ready: rematch.ready.length,
                of: rematch.of,
                sec: String(sec).padStart(2, '0'),
              })}
            </p>
          )}
          {onRematchTogether !== undefined && !closed && (
            <button type="button" data-testid="rematch-together" onClick={onRematchTogether}>
              {t('ui.rematchTogether.button')}
            </button>
          )}
          <button type="button" onClick={onLeave}>
            {t('ui.room.toHub')}
          </button>
        </div>
      )}
    </section>
  );
}
