/**
 * Results (ux-spec-v2 §6.10, #56): places by capital with its parts and the gap to the leader, a rematch button
 * stub (the rematch counter comes with the room flow), and the way back to the hub. In «Без анімацій» this is the
 * table the final animation ends on.
 */
import { playerOfSeat, type Config, type State } from '../board/model.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { resultRows } from './results.ts';

export interface ResultsProps {
  readonly state: State;
  readonly config: Config;
  readonly you: number | null;
  readonly onLeave: () => void;
}

export function Results({ state, config, you, onLeave }: ResultsProps) {
  const { t, locale } = useI18n();
  const amount = (n: number): string => formatAmount(locale, n);
  const rows = resultRows(state, config);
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
          {rows.map((r) => (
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
              <td>{amount(r.capital.total)}</td>
              <td>{amount(r.capital.cash)}</td>
              <td>{amount(r.capital.holdings)}</td>
              <td>{amount(r.capital.levels)}</td>
              <td>{amount(r.capital.pass)}</td>
            </tr>
          ))}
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
