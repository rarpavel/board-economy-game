/**
 * The solo fork (#95 decision 4, D66, UX v2 §6.1): a card on the hub after the first-launch steps. «Ні, навчи мене»
 * offers the first game once; «Так, покажи різницю» shows «3 відмінності» (texts-v1 §4.4). Invite-link players skip
 * it (D129). On the hub, not between the steps, so the hub stays one tap away.
 */
import { useEffect, useRef, useState } from 'react';
import type { EventProps } from '@rollisle/protocol';
import { createRulesetConfig } from '@rollisle/engine';
import { deviceStorage } from '../app/storage.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { bpPercent } from '../match/roleText.ts';
import { Button, ContextButton } from '../ui/index.ts';
import './onboarding.css';

/** `{limit}` outside a match (texts-v1 §4) and the first game's limit (D133). */
export const FIRST_GAME_LIMIT_MIN = 20;
export const FIRST_GAME_SEATS = 4;
const FORK_KEY = 'rl.forkPending';
const FIRST_OFFER_KEY = 'rl.firstOfferSeen';

type FlagStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Onboarding ended without an invite link: the hub shows the fork once. */
export function markForkPending(storage: FlagStorage): void {
  try {
    if (storage.getItem(FIRST_OFFER_KEY) === null) storage.setItem(FORK_KEY, '1');
  } catch {
    // Private mode: no fork; the hub still offers «Проти ботів».
  }
}

type ForkStep = 'fork' | 'first' | 'diff';

/**
 * The step the fork shows: an answer given before is kept, so leaving the hub for «Налаштування» or «Скіни» and coming
 * back does not ask again (persona playtest H6).
 */
export function forkStep(storage: FlagStorage): ForkStep {
  try {
    const v = storage.getItem(FORK_KEY);
    return v === 'first' || v === 'diff' ? v : 'fork';
  } catch {
    return 'fork';
  }
}

function rememberAnswer(storage: FlagStorage, step: 'first' | 'diff'): void {
  try {
    storage.setItem(FORK_KEY, step);
  } catch {
    // Private mode: the question may come again with the page.
  }
}

export function forkPending(storage: FlagStorage): boolean {
  try {
    return storage.getItem(FORK_KEY) !== null && storage.getItem(FIRST_OFFER_KEY) === null;
  } catch {
    return false;
  }
}

function forkSeen(storage: FlagStorage): void {
  try {
    storage.removeItem(FORK_KEY);
    storage.setItem(FIRST_OFFER_KEY, '1');
  } catch {
    // Private mode: the card goes with the page.
  }
}

export type ForkResult = 'firstGame' | 'hub';

const DIFFS = [1, 2, 3] as const;

export function Fork({
  onDone,
  track = () => undefined,
}: {
  readonly onDone: (next: ForkResult) => void;
  /** issue 100: the fork's `onboarding_step` events. */
  readonly track?: (e: EventProps<'onboarding_step'>) => void;
}) {
  const { t, locale } = useI18n();
  const [step, setStep] = useState<ForkStep>(() => forkStep(deviceStorage()));
  const values = {
    limit: String(FIRST_GAME_LIMIT_MIN),
    'rules.tradeMinShare': bpPercent(
      locale,
      createRulesetConfig(FIRST_GAME_LIMIT_MIN, FIRST_GAME_SEATS).trade.minReceiveBp,
    ),
  };
  const seen = (): void => forkSeen(deviceStorage());
  // issue 100: the fork is the last onboarding step of texts-v1 §10 (StrictMode runs the effect twice: counted once).
  const shown = useRef(step !== 'fork');
  useEffect(() => {
    if (shown.current) return;
    shown.current = true;
    track({ step: 'fork', action: 'shown' });
  }, [track]);
  const answer = (a: 'yes' | 'no'): void => {
    track({ step: 'fork', action: 'done', fork_answer: a });
    const next = a === 'yes' ? 'diff' : 'first';
    rememberAnswer(deviceStorage(), next);
    setStep(next);
  };

  if (step === 'fork') {
    return (
      <section
        className="rl-card play-option fork-card rl-fork"
        aria-labelledby="onb-fork"
        data-testid="onb-fork"
      >
        <h2 id="onb-fork">{t('onb.fork.q')}</h2>
        <Button onClick={() => answer('no')}>{t('onb.fork.no')}</Button>
        <Button onClick={() => answer('yes')}>{t('onb.fork.yes')}</Button>
      </section>
    );
  }
  if (step === 'first') {
    return (
      <section
        className="rl-card play-option fork-card rl-fork"
        aria-labelledby="onb-first"
        data-testid="onb-first"
      >
        <h2 id="onb-first">{t('onb.first.cta')}</h2>
        <ContextButton
          onClick={() => {
            seen();
            onDone('firstGame');
          }}
        >
          {t('onb.first.cta')}
        </ContextButton>
        <Button
          variant="text"
          onClick={() => {
            seen();
            onDone('hub');
          }}
        >
          {t('onb.first.skip')}
        </Button>
      </section>
    );
  }
  return (
    <section
      className="rl-card play-option fork-card rl-fork"
      aria-labelledby="onb-diff"
      data-testid="onb-diff"
    >
      <h2 id="onb-diff">{t('onb.diff.title')}</h2>
      <ol className="rl-fork-diffs">
        {DIFFS.map((n) => (
          <li key={n}>
            <strong>{t(`onb.diff.${n}.title`)}.</strong>{' '}
            <span>{t(`onb.diff.${n}.text`, values)}</span>
          </li>
        ))}
      </ol>
      <p className="hint">{t('onb.diff.more')}</p>
      <ContextButton
        onClick={() => {
          seen();
          onDone('hub');
        }}
      >
        {t('onb.diff.play')}
      </ContextButton>
    </section>
  );
}
