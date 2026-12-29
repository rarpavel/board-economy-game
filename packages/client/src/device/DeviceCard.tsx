/**
 * Spec §25 З980 on the hub: the unfinished match of this device with «Продовжити», or, without a connection, the word
 * that a match with bots can be played here.
 */
import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Banner, Button } from '../ui/index.ts';
import { savedDeviceMatch } from './deviceMatch.ts';

export function DeviceCard({
  offline,
  busy,
  onContinue,
}: {
  /** The device says it has no network. */
  readonly offline: boolean;
  readonly busy: boolean;
  readonly onContinue: () => void;
}) {
  const { t } = useI18n();
  const [saved] = useState(() => savedDeviceMatch());
  if (saved === null)
    return offline ? (
      <Banner tone="hint" testId="device-offer">
        {t('ui.device.offer')}
      </Banner>
    ) : null;
  return (
    <section className="rl-card inbox" data-testid="device-saved">
      <p>
        {saved.challenge === null
          ? t('ui.device.saved', { round: saved.round })
          : t('ui.device.savedChallenge', { name: t(`ui.challenge.${saved.challenge}.name`) })}
      </p>
      <div className="card-actions">
        <Button variant="primary" disabled={busy} onClick={onContinue}>
          {t('ui.device.continue')}
        </Button>
      </div>
    </section>
  );
}

/** What the player reads before the start (D1240), and that the unfinished match gives way (D1243). */
export function DeviceNote() {
  const { t } = useI18n();
  const [saved] = useState(() => savedDeviceMatch() !== null);
  return (
    <p className="meta" data-testid="device-note">
      {t('ui.device.before')}
      {saved && ` ${t('ui.device.replaces')}`}
    </p>
  );
}
