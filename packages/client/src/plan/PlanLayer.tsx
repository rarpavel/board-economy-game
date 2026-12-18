/**
 * The «План» DOM layer (UX v2 §7.1, issue 106 decisions 1–3): the accessible mirror of the board beside the canvas,
 * always mounted. Landmarks named by their `<h2>`: Стан партії, Гравці, Поле, Журнал (Дії and Моє майно are the
 * match panels themselves for now). The field is a group of 32 cell buttons with a roving tabindex, not a list (F5),
 * so a screen reader does not add «1 of 32» to a name that starts with the cell index. Hidden until a control inside
 * takes focus; then it shows as a panel for sighted keyboard players.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { SkinManifest } from '@rollisle/skins';
import type { Config, State } from '../board/model.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { cardKey } from '../match/CardPanel.tsx';
import { placeOf } from '../match/MatchSheet.tsx';
import { clockText } from '../match/results.ts';
import { formatAmount } from '../i18n/i18n.ts';
import type { RoomSession } from '../net/session.ts';
import { fieldLabels, playerLine } from './planModel.ts';

export interface JournalLine {
  readonly id: number;
  readonly text: string;
}

/** Lines the journal keeps. */
export const JOURNAL_MAX = 100;

export interface PlanLayerProps {
  readonly state: State;
  readonly config: Config;
  readonly you: number | null;
  readonly timers: RoomSession['timers'];
  readonly zapas: ReadonlyMap<number, number>;
  readonly skin: SkinManifest | null;
  /** Everything the live regions said, newest first; `id` counts up, so a line keeps its node. */
  readonly journal: readonly JournalLine[];
  /** D209 (issue 106 decision 6): focus came into «План»; the match asks the room for personal ×2 timers. */
  readonly onOpen?: () => void;
}

function Landmark({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

export function PlanLayer({
  state,
  config,
  you,
  timers,
  zapas,
  skin,
  journal,
  onOpen,
}: PlanLayerProps) {
  const { t, locale } = useI18n();
  const text = { t, locale, skin };
  const cells = fieldLabels(state, config, you, text);
  const [active, setActive] = useState(0);
  const field = useRef<HTMLDivElement | null>(null);
  const place = you === null ? null : placeOf(state, config, you);
  // The room sends the clock now and then; between messages it runs on from when the last one came (as ClockBar).
  const timersAt = useRef({ timers, at: performance.now() });
  if (timersAt.current.timers !== timers) timersAt.current = { timers, at: performance.now() };
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const move = (to: number): void => {
    const next = (to + cells.length) % cells.length;
    setActive(next);
    field.current?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const step: Record<string, number | 'home' | 'end'> = {
      ArrowRight: 1,
      ArrowDown: 1,
      ArrowLeft: -1,
      ArrowUp: -1,
      Home: 'home',
      End: 'end',
    };
    const s = step[e.key];
    if (s === undefined) return;
    e.preventDefault();
    move(s === 'home' ? 0 : s === 'end' ? cells.length - 1 : active + s);
  };

  return (
    <div className="plan" data-testid="plan" onFocus={onOpen}>
      <Landmark title={t('ui.plan.state')}>
        <ul>
          {timers !== null && (
            <li>
              {t('ui.match.clock', {
                clock: clockText(
                  Math.min(
                    timers.limitMs,
                    timers.clockMs + (performance.now() - timersAt.current.at),
                  ),
                ),
                limit: String(Math.round(timers.limitMs / 60000)),
              })}
            </li>
          )}
          <li>{t('ui.plan.round', { round: state.round })}</li>
          {state.globalEvent !== null && (
            <li>{t('ui.plan.global', { title: t(cardKey(state.globalEvent.cardId, 'title')) })}</li>
          )}
          {place !== null && (
            <li>
              {place.gap === 0
                ? t('ui.sheet.leader')
                : t('ui.sheet.place', {
                    place: String(place.place),
                    amount: formatAmount(locale, place.gap),
                  })}
            </li>
          )}
        </ul>
      </Landmark>
      <Landmark title={t('ui.plan.players')}>
        <ul data-testid="plan-players">
          {state.seats.map((s) => (
            <li key={s.seat} aria-current={state.turn?.seat === s.seat ? 'step' : undefined}>
              {playerLine(state, config, s.seat, zapas.get(s.seat), text)}
            </li>
          ))}
        </ul>
      </Landmark>
      <Landmark title={t('ui.plan.field')}>
        <div
          ref={field}
          role="group"
          aria-label={t('ui.plan.field')}
          data-testid="plan-field"
          onKeyDown={onKey}
        >
          {cells.map((label, i) => (
            <button
              key={i}
              type="button"
              tabIndex={i === active ? 0 : -1}
              onFocus={() => setActive(i)}
            >
              {label}
            </button>
          ))}
        </div>
      </Landmark>
      <Landmark title={t('ui.plan.journal')}>
        {journal.length === 0 ? (
          <p>{t('ui.plan.journalEmpty')}</p>
        ) : (
          <ol data-testid="plan-journal">
            {journal.map((line) => (
              <li key={line.id}>{line.text}</li>
            ))}
          </ol>
        )}
      </Landmark>
    </div>
  );
}
