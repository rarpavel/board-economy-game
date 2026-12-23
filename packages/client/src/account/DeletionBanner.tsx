/**
 * An account signed in during its 7 days before deletion (spec §16а, UX v2 §4.3 step 3, issue 109 decision 5): every
 * other API refuses it, so the hub says when it goes and offers «Скасувати видалення» or «Вийти».
 */
import { useEffect, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { AccountApi } from '../net/account.ts';
import { Button, ContextButton } from '../ui/index.ts';
import './account.css';
import { startOver } from './DeleteAccount.tsx';

export interface DeletionBannerProps {
  /** Injected in tests. */
  readonly api?: AccountApi;
  readonly done?: () => void;
}

export function DeletionBanner({ api: given, done }: DeletionBannerProps) {
  const { t, locale } = useI18n();
  const [api] = useState(() => given ?? new AccountApi(ENDPOINT, TOKENS));
  const [at, setAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  /** g6 F5-L1: the cancel says the account stays, until «Зрозуміло». */
  const [kept, setKept] = useState(false);

  useEffect(() => {
    let live = true;
    void api.session().then((s) => {
      if (live && s !== null && !s.guest) setAt(s.deletionAt);
    });
    return () => {
      live = false;
    };
  }, [api]);

  if (kept)
    return (
      <section className="rl-card rl-deletion" data-testid="deletion-kept">
        <p role="status">{t('ui.account.deletionCancelled')}</p>
        <Button variant="text" onClick={() => setKept(false)} data-testid="deletion-kept-ok">
          {t('ui.account.ok')}
        </Button>
      </section>
    );
  if (at === null) return null;
  return (
    <section className="rl-card rl-deletion" role="alert" data-testid="deletion-banner">
      <p>
        {t('ui.account.deleteScheduled', {
          date: new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(at),
        })}
      </p>
      {failed && <p className="meta">{t('ui.hub.noConnection')}</p>}
      <ContextButton
        busy={busy}
        data-testid="deletion-cancel"
        onClick={() => {
          if (busy) return;
          setBusy(true);
          setFailed(false);
          void api.cancelDeletion().then((ok) => {
            setBusy(false);
            if (ok) {
              setAt(null);
              setKept(true);
            } else setFailed(true);
          });
        }}
      >
        {t('ui.account.cancelDeletion')}
      </ContextButton>
      <Button
        variant="text"
        data-testid="deletion-sign-out"
        onClick={() => void api.signOut().finally(() => void startOver(done))}
      >
        {t('ui.account.signOut')}
      </Button>
    </section>
  );
}
