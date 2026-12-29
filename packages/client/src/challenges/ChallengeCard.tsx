/** «Випробування» among the ways to play on the hub (spec §25 З950): what it is, how many are passed, and the list. */
import { lazy, Suspense } from 'react';
import type { ChallengeId } from '@rollisle/protocol';
import { dayOf, type DayId } from '@rollisle/protocol/day';
import { importOrReloadOnce, reloadPage } from '../app/retryImport.ts';
import { keepInTabOverReload, tabStorage } from '../app/storage.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Switch } from '../ui/forms/index.ts';
import { Button } from '../ui/index.ts';
import { SheetOverlay } from '../ui/overlay/index.ts';
import { DeviceNote } from '../device/DeviceCard.tsx';
import { CHALLENGE_COUNT, dailyPassed, passedChallenges } from './progress.ts';

const importList = () => import('./ChallengeList.tsx');
const ChallengeList = lazy(async () => ({
  default: (await importOrReloadOnce(importList, tabStorage(), keepInTabOverReload, reloadPage))
    .ChallengeList,
}));

export function ChallengeCard({ onOpen }: { readonly onOpen: () => void }) {
  const { t } = useI18n();
  const n = passedChallenges().length;
  return (
    <section
      aria-labelledby="challenges-h"
      className="rl-card play-option"
      data-testid="play-challenges"
    >
      <h2 id="challenges-h">{t('ui.challenge.title')}</h2>
      <p className="meta">{t('ui.challenge.desc')}</p>
      <p className="meta" data-testid="daily-line">
        {t(dailyPassed(dayOf(new Date())) === null ? 'ui.daily.waits' : 'ui.daily.done')}
      </p>
      {n > 0 && (
        <p className="meta" data-testid="challenges-passed">
          {t('ui.challenge.progress', { n, total: CHALLENGE_COUNT })}
        </p>
      )}
      <Button variant="primary" data-testid="challenges-open" onClick={onOpen}>
        {t('ui.challenge.open')}
      </Button>
    </section>
  );
}

export function ChallengeSheet({
  open,
  busy,
  device = null,
  onDevice,
  onClose,
  onStart,
  onDaily,
}: {
  readonly open: boolean;
  readonly busy: boolean;
  /** Spec §25 З980: runs on this device (`'only'`: no other way now) or not; null = the question does not arise. */
  readonly device?: boolean | 'only' | null;
  readonly onDevice?: (on: boolean) => void;
  readonly onClose: () => void;
  readonly onStart: (id: ChallengeId) => void;
  /** З1020: the challenge of the day, always on this device; `'saved'` goes on with it. */
  readonly onDaily?: ((what: DayId | 'saved') => void) | undefined;
}) {
  const { t } = useI18n();
  return (
    <SheetOverlay
      open={open}
      onClose={onClose}
      title={t('ui.challenge.title')}
      closeLabel={t('ui.common.close')}
      size="tall"
      testId="challenge-sheet"
    >
      {typeof device === 'boolean' && onDevice !== undefined && (
        <Switch
          testId="challenge-on-device"
          checked={device}
          onChange={onDevice}
          label={t('ui.device.start')}
        />
      )}
      {(device === 'only' || device === true) && <DeviceNote />}
      <Suspense fallback={null}>
        <ChallengeList
          passed={passedChallenges()}
          busy={busy}
          onStart={onStart}
          daily={onDaily && { warned: device === 'only' || device === true, onStart: onDaily }}
        />
      </Suspense>
    </SheetOverlay>
  );
}
