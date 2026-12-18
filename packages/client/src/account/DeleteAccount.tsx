/**
 * «Видалити акаунт» (UX v2 §4.3, spec §16а, issue 109 decision 5): what goes and what stays, a checkbox, then
 * «Видалити назавжди». A guest is deleted at once; an account gets 7 days to cancel and is signed out everywhere. An
 * account whose session is older than 10 minutes confirms with an email code first. Either way this device then starts
 * over from the first-launch steps (age included), like a moved session.
 */
import { useId, useState } from 'react';
import { TOKENS } from '../app/endpoint.ts';
import { deviceStorage } from '../app/storage.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { AccountApi } from '../net/account.ts';
import { forgetOnboarded } from '../onboarding/state.ts';
import { ContextButton } from '../ui/index.ts';
import { LinkEmail } from './LinkEmail.tsx';

/** The device forgets the player and goes back to the first-launch steps. */
export async function startOver(reload: () => void = () => location.reload()): Promise<void> {
  await TOKENS.clear();
  forgetOnboarded(deviceStorage());
  reload();
}

export interface DeleteAccountProps {
  readonly api: AccountApi;
  readonly guest: boolean;
  readonly onCancel: () => void;
  /** Injected in tests. */
  readonly done?: () => void;
}

export function DeleteAccount({ api, guest, onCancel, done }: DeleteAccountProps) {
  const { t, locale } = useI18n();
  const id = useId();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<MessageKey | null>(null);
  const [reauth, setReauth] = useState(false);
  const [scheduled, setScheduled] = useState<Date | null>(null);
  const finish = (): void => void startOver(done);

  const remove = async (): Promise<void> => {
    if (busy || !agreed) return;
    setBusy(true);
    setLine(null);
    const r = await api.deleteAccount();
    setBusy(false);
    if ('deleted' in r) {
      if (r.deleted === 'now') return finish();
      return setScheduled(r.at);
    }
    if (r.refused === 'reauth') return setReauth(true);
    setLine(r.refused === 'inMatch' ? 'ui.account.deleteInMatch' : 'ui.hub.noConnection');
  };

  if (scheduled !== null)
    return (
      <div className="delete-account" data-testid="delete-scheduled">
        <p role="status">
          {t('ui.account.deleteScheduled', {
            date: new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(scheduled),
          })}
        </p>
        <ContextButton onClick={finish} data-testid="delete-ok">
          {t('ui.account.ok')}
        </ContextButton>
      </div>
    );

  if (reauth)
    return (
      <div className="delete-account" data-testid="delete-reauth">
        <p>{t('ui.account.deleteReauth')}</p>
        <LinkEmail
          api={api}
          mode="signIn"
          onLinked={() => {
            setReauth(false);
            void remove();
          }}
          onCancel={onCancel}
        />
      </div>
    );

  return (
    <div className="delete-account" data-testid="delete-account">
      <p>{t('ui.account.deleteLose')}</p>
      <p className="meta">{t('ui.account.deleteKeep')}</p>
      <label className="waiver" htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          data-testid="delete-agree"
          checked={agreed}
          onChange={(e) => setAgreed(e.currentTarget.checked)}
        />{' '}
        {t(guest ? 'ui.account.deleteAgreeGuest' : 'ui.account.deleteAgree')}
      </label>
      <p role="status" data-testid="delete-line">
        {line === null ? '' : t(line)}
      </p>
      <div className="card-actions buy-actions">
        <ContextButton
          critical
          busy={busy}
          disabled={busy || !agreed}
          onClick={() => void remove()}
          data-testid="delete-forever"
        >
          {t('ui.account.deleteForever')}
        </ContextButton>
        <ContextButton onClick={onCancel} data-testid="delete-cancel">
          {t('ui.shop.cancel')}
        </ContextButton>
      </div>
    </div>
  );
}
