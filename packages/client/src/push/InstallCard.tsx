/**
 * Hub card «Додати Rollisle на екран?» (spec §25 З800, texts §4.350): after the first finished match, never beside
 * another question, until the player answers it once on this device. A nudge, so never for 13–17 (spec 121 decision 6);
 * Settings keep the same button for everyone (`InstallSetting`).
 */
import { useEffect, useState } from 'react';
import { analytics } from '../analytics/instance.ts';
import { useConsent } from '../analytics/useConsent.ts';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { deviceStorage } from '../app/storage.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { AccountApi } from '../net/account.ts';
import { loadPolicy } from '../net/me.ts';
import { Button } from '../ui/index.ts';
import { Modal } from '../ui/overlay/index.ts';
import { ASKED_KEY } from './ask.ts';
import { installAnswered, markInstallAnswered, promptInstall, useInstallWay } from './install.ts';
import './install.css';

export function InstallCard({ hidden = false }: { readonly hidden?: boolean }) {
  const { t } = useI18n();
  const way = useInstallWay();
  const consent = useConsent(analytics());
  const [answered, setAnswered] = useState(installAnswered);
  /** Null until the server answers; then whether the session is a guest's (the steps warn a guest). */
  const [player, setPlayer] = useState<{ readonly guest: boolean } | null>(null);
  const [steps, setSteps] = useState(false);
  // On iPhone the push card on the results (`PushAsk`) shows the same steps: once is enough.
  const told = way === 'steps' && deviceStorage().getItem(ASKED_KEY) !== null;
  const due = !hidden && !answered && !told && way !== null && consent !== 'pending';

  useEffect(() => {
    if (!due) return;
    let live = true;
    void Promise.all([
      loadPolicy(ENDPOINT, TOKENS),
      way === 'steps' ? new AccountApi(ENDPOINT, TOKENS).isGuest() : null,
    ]).then(([policy, guest]) => {
      if (live && policy?.nudges === true) setPlayer({ guest: guest === true });
    });
    return () => {
      live = false;
    };
  }, [due, way]);

  if (!due || player === null) return null;
  const answer = (): void => {
    markInstallAnswered();
    setAnswered(true);
  };
  return (
    <section className="rl-card rl-install" aria-labelledby="install-h" data-testid="install-card">
      <h2 id="install-h">{t('ui.install.title')}</h2>
      <p className="meta">{t(way === 'steps' ? 'ui.install.textSteps' : 'ui.install.text')}</p>
      <div className="rl-install-actions">
        <Button
          data-testid="install-add"
          onClick={() => {
            if (way === 'steps') {
              // Remembered now: the player may go to Safari's «Share» and never close the steps.
              markInstallAnswered();
              setSteps(true);
              return;
            }
            answer();
            void promptInstall();
          }}
        >
          {t(way === 'steps' ? 'ui.install.how' : 'ui.install.add')}
        </Button>
        <Button data-testid="install-later" onClick={answer}>
          {t('ui.push.ask.later')}
        </Button>
      </div>
      <Modal
        open={steps}
        onClose={answer}
        title={t('ui.install.stepsTitle')}
        testId="install-steps"
        actions={
          <Button variant="primary" onClick={answer} data-testid="install-steps-ok">
            {t('ui.push.ask.ok')}
          </Button>
        }
      >
        {player.guest && <p className="rl-install-guest">{t('ui.install.guest')}</p>}
        <ol className="push-steps">
          <li>{t('ui.push.ask.step1')}</li>
          <li>{t('ui.push.ask.step2')}</li>
        </ol>
      </Modal>
    </section>
  );
}
