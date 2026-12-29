/**
 * Spec §25 З980 on the hub: the unfinished match of this device with «Продовжити», or, without a connection, the word
 * that a match with bots can be played here.
 */
import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { challengeName } from '../challenges/name.ts';
import { useOnline } from '../net/online.ts';
import { fieldOnDevice } from '../offline/field.ts';
import { skinName } from '../og/og.ts';
import { useRoomSkinPref } from '../skin/roomSkin.ts';
import { Banner, Button } from '../ui/index.ts';
import { savedDeviceMatch } from './deviceMatch.ts';

export function DeviceCard({
  offline,
  failed,
  busy,
  onContinue,
}: {
  /** The device says it has no network. */
  readonly offline: boolean;
  /** Something has just failed for want of a network: the offer says so aloud, in place of «Немає зв'язку» (З942). */
  readonly failed: boolean;
  readonly busy: boolean;
  readonly onContinue: () => void;
}) {
  const { t, locale } = useI18n();
  const [saved] = useState(() => savedDeviceMatch());
  if (saved === null)
    return offline ? (
      // A new element is read aloud; a changed role on the old one often is not.
      <Banner
        key={failed ? 'failed' : 'offer'}
        tone="hint"
        role={failed ? 'alert' : 'status'}
        testId="device-offer"
      >
        {t('ui.device.offer')}
      </Banner>
    ) : null;
  return (
    <section className="rl-card inbox" data-testid="device-saved">
      <p>
        {saved.names !== undefined
          ? t('ui.together.saved', { names: saved.names.join(', '), round: saved.round })
          : saved.challenge === null
            ? t('ui.device.saved', { round: saved.round })
            : t('ui.device.savedChallenge', { name: challengeName(t, locale, saved.challenge) })}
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
  /** З942: the field this device has in place of the player's own, whose pictures it has not kept yet. */
  const own = useRoomSkinPref();
  const online = useOnline();
  const [field, setField] = useState(own);
  useEffect(() => {
    let on = true;
    void fieldOnDevice(own).then((f) => on && setField(f));
    return () => {
      on = false;
    };
  }, [own, online]);
  return (
    <p className="meta" data-testid="device-note">
      {t('ui.device.before')}
      {field !== own && ` ${t('ui.device.field', { skin: skinName(t, field) })}`}
      {saved && ` ${t('ui.device.replaces')}`}
    </p>
  );
}
