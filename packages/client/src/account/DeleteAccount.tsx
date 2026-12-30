/**
 * «Видалити акаунт» (UX v2 §4.3, spec §16а, issue 109 decision 5): what goes and what stays, a checkbox, then
 * «Видалити назавжди». A guest is deleted at once; an account gets 7 days to cancel and is signed out everywhere. An
 * account whose session is older than 10 minutes confirms with an email code first. Either way this device then starts
 * over from the first-launch steps (age included), like a moved session.
 */
import { useEffect, useRef, useState } from 'react';
import { startOver as startOverDevice } from '../app/sessionCheck.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { AccountApi } from '../net/account.ts';
import { Button, ContextButton } from '../ui/index.ts';
import { Checkbox } from '../ui/forms/index.ts';
import './account.css';
import { LinkEmail } from './LinkEmail.tsx';

/** The device forgets the player and goes back to the first-launch steps. */
export function startOver(reload: () => void = () => location.reload()): Promise<void> {
  return startOverDevice(null, reload);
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
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<MessageKey | null>(null);
  const [reauth, setReauth] = useState(false);
  const [scheduled, setScheduled] = useState<Date | null>(null);
  const finish = (): void => void startOver(done);
  const ref = useRef<HTMLDivElement>(null);
  // g6 F5-M1: the warning opens below the button on a phone; it comes into view.
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [scheduled, reauth]);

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
      <div ref={ref} className="delete-account rl-delete" data-testid="delete-scheduled">
        <p role="status">
          {t('ui.account.deleteScheduled', {
            date: new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(scheduled),
          })}
        </p>
        {/* g6 F5-H1: how to change one's mind, before the device forgets the player. */}
        <p data-testid="delete-undo">{t('ui.account.deleteUndo')}</p>
        <ContextButton onClick={finish} data-testid="delete-ok">
          {t('ui.account.ok')}
        </ContextButton>
      </div>
    );

  if (reauth)
    return (
      <div ref={ref} className="delete-account rl-delete" data-testid="delete-reauth">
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
    <div ref={ref} className="delete-account rl-delete" data-testid="delete-account">
      {/* Clarity audit H4: the warning alone read as «already deleted». */}
      <p className="rl-delete-not-yet" data-testid="delete-not-yet">
        {t('ui.account.deleteNotYet')}
      </p>
      <p>{t('ui.account.deleteLose')}</p>
      <p className="meta">{t('ui.account.deleteKeep')}</p>
      <Checkbox
        testId="delete-agree"
        checked={agreed}
        onChange={setAgreed}
        label={t(guest ? 'ui.account.deleteAgreeGuest' : 'ui.account.deleteAgree')}
      />
      <div role="status">
        <p data-testid="delete-line">{line === null ? '' : t(line)}</p>
        {/* З1091: a player who left for good keeps the seat (a bot plays it) and has nothing more to leave. */}
        {line === 'ui.account.deleteInMatch' && (
          <p className="meta" data-testid="delete-after-match">
            {t('ui.account.deleteAfterMatch')}
          </p>
        )}
      </div>
      <ContextButton
        critical
        busy={busy}
        disabled={busy || !agreed}
        onClick={() => void remove()}
        data-testid="delete-forever"
      >
        {t('ui.account.deleteForever')}
      </ContextButton>
      {/* Clarity audit r2 menus L2: as plain as the red button, and not «Скасувати» beside «це не скасувати». */}
      <Button onClick={onCancel} data-testid="delete-cancel">
        {t('ui.account.deleteKeepIt')}
      </Button>
    </div>
  );
}
