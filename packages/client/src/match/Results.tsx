/**
 * Results (ux-spec-v2 §6.10, #56): places by capital with its parts and the gap to the leader, a rematch button
 * stub (the rematch counter comes with the room flow), and the way back to the hub. The capital counts up component
 * by component (#88, C15); in «Без анімацій» this is the table the final animation ends on, shown at once.
 */
import { playerOfSeat, type Config, type State } from '../board/model.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { useEffect } from 'react';
import { audio } from '../audio/engine.ts';
import { resultCue } from '../audio/cues.ts';
import { useCountUp } from '../motion/countUp.ts';
import type { MotionMode } from '../motion/timing.ts';
import { resultRows } from './results.ts';

export interface ResultsProps {
  readonly state: State;
  readonly config: Config;
  readonly you: number | null;
  readonly onLeave: () => void;
  /** Starts the frame source the count-up runs on (the board ticker). */
  readonly wake?: () => boolean;
  readonly mode?: MotionMode;
}

const NO_FRAMES = (): boolean => false;

export function Results({
  state,
  config,
  you,
  onLeave,
  wake = NO_FRAMES,
  mode = 'normal',
}: ResultsProps) {
  const { t, locale } = useI18n();
  const amount = (n: number): string => formatAmount(locale, n);
  const rows = resultRows(state, config);
  const place = rows.find((r) => r.seat === you)?.place ?? null;
  useEffect(() => {
    // Once per results screen: first place wins, any other place loses; spectators hear nothing.
    const cue = resultCue(place);
    if (cue !== null) audio().play(cue);
  }, [place]);
  const shown = useCountUp(
    rows.map((r) => [r.capital.cash, r.capital.holdings, r.capital.levels, r.capital.pass]),
    mode,
    wake,
  );
  return (
    <section className="results" data-testid="results" aria-labelledby="results-title">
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
      <div className="results-actions">
        <button type="button" className="primary" aria-disabled="true">
          {t('ui.results.rematch')}
        </button>
        <button type="button" onClick={onLeave}>
          {t('ui.room.toHub')}
        </button>
      </div>
    </section>
  );
}
