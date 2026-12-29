/**
 * A challenge during its match (spec §25 З950, texts §4.427): the chip with the goal's progress and the round, the
 * goal in full on a tap, and the end instead of the usual results. What counts is `challengeStatus`, the same function
 * the bot simulator measured the difficulty with.
 */
import { useEffect, useState } from 'react';
import {
  bestGroup,
  CHALLENGES,
  challengeStatus,
  levelsOf,
  mortgagedOf,
  type ChallengeTable,
} from '@rollisle/protocol/challenges';
import { dayOf, isDay } from '@rollisle/protocol/day';
import type { Config, State } from '../board/model.ts';
import type { Translate } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { placeOf } from '../match/MatchSheet.tsx';
import { capitalOf } from '../match/results.ts';
import { Button, ContextButton } from '../ui/index.ts';
import { Modal } from '../ui/overlay/index.ts';
import { goalText, tableOf } from './daily.ts';
import { challengeName } from './name.ts';
import { markChallengePassed, markDailyPassed, type ChallengeKey } from './progress.ts';
import { ShareDay } from './ShareDay.tsx';
import './challenges.css';

type Seat = State['seats'][number]['seat'];

/** What MatchScreen needs to play a match as a challenge. */
export interface ChallengeRun {
  readonly id: ChallengeKey;
  /** Passed or failed: the room is no longer needed. */
  readonly onEnd: () => void;
  readonly onStart: (id: ChallengeKey) => void;
  readonly onList: () => void;
}

/** «Рівні: 3 з 7»: how far the goal is, from the table the board has played. */
export function goalLine(
  t: Translate,
  c: ChallengeTable,
  state: State,
  config: Config,
  me: Seat,
): string {
  switch (c.goal.kind) {
    case 'group': {
      const g = bestGroup(state, config.board, me);
      return t('ui.challenge.at.group', { n: g.have, total: g.of });
    }
    case 'levels':
      return t('ui.challenge.at.levels', { n: levelsOf(state, me), total: c.goal.levels });
    case 'debtFree':
      return t('ui.challenge.at.debtFree', {
        n: mortgagedOf(state, me),
        cash: state.seats.find((s) => s.seat === me)?.cash ?? 0,
        total: c.goal.cash,
      });
    case 'lead':
      return t('ui.challenge.at.lead', {
        n: placeOf(state, config, me).place,
        total: state.seats.filter((s) => s.status === 'active').length,
      });
    case 'lastStanding':
      return t('ui.challenge.at.lastStanding', {
        n: state.seats.filter((s) => s.seat !== me && s.status === 'active').length,
      });
  }
}

interface End {
  readonly won: boolean;
  /** The seat is out of the game, not out of rounds. */
  readonly out: boolean;
  readonly line: string;
  readonly round: number;
}

export function ChallengeGoal({
  run,
  state,
  config,
  me,
  settled,
  onLeave,
}: {
  readonly run: ChallengeRun;
  /** The table the board has played. */
  readonly state: State;
  readonly config: Config;
  readonly me: Seat;
  /** The board has nothing left to play: the end does not cover the move that brought it. */
  readonly settled: boolean;
  readonly onLeave: () => void;
}) {
  const { t, locale } = useI18n();
  const [asked, setAsked] = useState(false);
  const [end, setEnd] = useState<End | null>(null);
  const c = tableOf(run.id);
  const status = challengeStatus(
    c,
    state,
    config.board,
    (seat) => capitalOf(state, config, seat).total,
    me,
  );
  const out = state.seats.find((s) => s.seat === me)?.status !== 'active';
  const line = goalLine(t, c, state, config, me);
  const round = Math.min(state.round, c.rounds);
  if (end === null && settled && status !== 'open')
    setEnd({ won: status === 'won', out, line, round });
  const won = end?.won;
  const endRound = end?.round ?? 0;
  const { id, onEnd } = run;
  useEffect(() => {
    if (won === undefined) return;
    if (won && isDay(id)) markDailyPassed(id, endRound);
    else if (won && !isDay(id)) markChallengePassed(id);
    onEnd();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per end; onEnd is a new function on every render
  }, [won, id]);
  const next = isDay(id) ? undefined : CHALLENGES[CHALLENGES.findIndex((x) => x.id === id) + 1];
  const name = challengeName(t, locale, id);
  const roundLine = t('ui.challenge.round', { n: round, total: c.rounds });
  return (
    <>
      <Button
        className="rl-chip challenge-chip"
        aria-haspopup="dialog"
        data-testid="challenge-goal"
        onClick={() => setAsked(true)}
      >
        <span className="visually-hidden">{t('ui.challenge.goal')}: </span>
        <span>{line}</span> <span className="challenge-round">{roundLine}</span>
      </Button>
      <Modal
        open={asked && end === null}
        onClose={() => setAsked(false)}
        title={name}
        description={goalText(t, id)}
        closeLabel={t('ui.common.close')}
        testId="challenge-about"
      >
        <p className="meta">
          {line} · {roundLine}
        </p>
      </Modal>
      <Modal
        open={end !== null}
        forced
        title={t(end?.won === true ? 'ui.challenge.won' : 'ui.challenge.lost')}
        description={
          end === null
            ? undefined
            : end.won
              ? t('ui.challenge.wonText', { name, n: end.round, total: c.rounds })
              : t(end.out ? 'ui.challenge.lostOut' : 'ui.challenge.lostText', { name })
        }
        testId="challenge-end"
        actions={
          <>
            <Button data-testid="challenge-hub" onClick={onLeave}>
              {t('ui.room.toHub')}
            </Button>
            <Button
              data-autofocus={end?.won === true && next === undefined ? '' : undefined}
              data-testid="challenge-list-open"
              onClick={run.onList}
            >
              {t('ui.challenge.list')}
            </Button>
            {(end?.won !== true || next !== undefined) && (
              <ContextButton
                data-autofocus=""
                data-testid="challenge-main"
                onClick={() => run.onStart(end?.won === true && next !== undefined ? next.id : id)}
              >
                {t(end?.won === true ? 'ui.challenge.next' : 'ui.challenge.again')}
              </ContextButton>
            )}
          </>
        }
      >
        {end !== null && !end.won && !end.out && <p className="meta">{end.line}</p>}
        {end !== null && isDay(id) && dayOf(new Date()) === id && (
          <p className="meta">{t('ui.daily.tomorrow')}</p>
        )}
        {end?.won === true && isDay(id) && <ShareDay day={id} round={end.round} total={c.rounds} />}
      </Modal>
    </>
  );
}
