/**
 * The solo fork (#95 decision 4, D66, UX v2 §6.1): a card on the hub after the first-launch steps. «Так, почати навчальну партію»
 * starts the first game at once; «Ні, лише коротко: чим ця гра інша» shows «3 відмінності» (texts-v1 §4.4), whose «Грати» starts a
 * match against bots (UI redesign S10: one tap each instead of two, persona playtest H6). Invite-link players skip it
 * (D129). On the hub, not between the steps, so the hub stays one tap away.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { EventProps } from '@rollisle/protocol';
import { createRulesetConfig } from '@rollisle/engine';
import { deviceStorage } from '../app/storage.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { bpPercent } from '../match/roleText.ts';
import { Button, ContextButton } from '../ui/index.ts';
import { CloseButton } from '../ui/overlay/index.ts';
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

type ForkStep = 'fork' | 'diff';

/**
 * The step the fork shows: an answer given before is kept, so leaving the hub for «Налаштування» or «Скіни» and coming
 * back does not ask again (persona playtest H6).
 */
export function forkStep(storage: FlagStorage): ForkStep {
  try {
    const v = storage.getItem(FORK_KEY);
    return v === 'diff' ? v : 'fork';
  } catch {
    return 'fork';
  }
}

function rememberAnswer(storage: FlagStorage, step: 'diff'): void {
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

/** The fork is answered for good (its own buttons, or a match started from the hub). */
export function forkSeen(storage: FlagStorage): void {
  try {
    storage.removeItem(FORK_KEY);
    storage.setItem(FIRST_OFFER_KEY, '1');
  } catch {
    // Private mode: the card goes with the page.
  }
}

/** `firstGame`: the «Перша гра» preset; `solo`: a match against bots with the hub's options («Грати» on «3 відмінності»). */
export type ForkResult = 'firstGame' | 'solo';

const DIFFS = [1, 2, 3] as const;

export function Fork({
  onDone,
  onClose,
  track = () => undefined,
  diffCard = null,
}: {
  readonly onDone: (next: ForkResult) => void;
  /** Menus clarity audit r1 M9: «✕» answers nothing; the hub's «Грати» stays the way to play. */
  readonly onClose?: () => void;
  /** issue 100: the fork's `onboarding_step` events. */
  readonly track?: (e: EventProps<'onboarding_step'>) => void;
  /** Counts «3 відмінності» as read (CardSeen), drawn inside that card. */
  readonly diffCard?: ReactNode;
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
  // «Так, почати навчальну партію» starts the first game at once: the answer already asked for it (S10, persona playtest H6).
  const answer = (a: 'yes' | 'no'): void => {
    track({ step: 'fork', action: 'done', fork_answer: a });
    if (a === 'no') {
      seen();
      onDone('firstGame');
      return;
    }
    rememberAnswer(deviceStorage(), 'diff');
    setStep('diff');
  };

  if (step === 'fork') {
    return (
      <section
        className="rl-card play-option fork-card rl-fork"
        aria-labelledby="onb-fork"
        data-testid="onb-fork"
      >
        <h2 id="onb-fork">{t('onb.fork.q')}</h2>
        {onClose !== undefined && (
          <CloseButton
            label={t('ui.common.close')}
            onClick={() => {
              track({ step: 'fork', action: 'skip' });
              seen();
              onClose();
            }}
          />
        )}
        <Button onClick={() => answer('no')}>{t('onb.fork.no')}</Button>
        <Button onClick={() => answer('yes')}>{t('onb.fork.yes')}</Button>
      </section>
    );
  }
  return (
    <section
      className="rl-card play-option fork-card rl-fork"
      aria-labelledby="onb-diff"
      data-testid="onb-diff"
    >
      {diffCard}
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
          onDone('solo');
        }}
      >
        {t('onb.diff.play')}
      </ContextButton>
    </section>
  );
}
