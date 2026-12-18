/**
 * «Профіль → Акаунт» (UX v2 §4.3 items 2 and 7, issue 109 decision 7): a guest sees «Ти граєш як гість…» and «Прив'язати»,
 * which opens the email code steps here; an account sees «Вхід прив'язано» and «Вийти». «Видалити акаунт» for
 * both (spec §16а). Google, Apple and Discord join once the server lists them.
 */
import { useEffect, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { AccountApi } from '../net/account.ts';
import { Button } from '../ui/index.ts';
import { DeleteAccount, startOver } from './DeleteAccount.tsx';
import { LinkEmail } from './LinkEmail.tsx';

export interface AccountSectionProps {
  /** Injected in tests. */
  readonly api?: AccountApi;
  /** Injected in tests: what happens once this device forgets the player (default: reload into onboarding). */
  readonly done?: () => void;
}

type State = 'loading' | 'guest' | 'linking' | 'account' | 'linked' | null;

export function AccountSection({ api: given, done }: AccountSectionProps) {
  const { t } = useI18n();
  const [api] = useState(() => given ?? new AccountApi(ENDPOINT, TOKENS));
  const [state, setState] = useState<State>('loading');
  /** «Видалити акаунт» is open (for a guest too, spec §16а). */
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void api.isGuest().then((guest) => {
      if (live) setState(guest === null ? null : guest ? 'guest' : 'account');
    });
    return () => {
      live = false;
    };
  }, [api]);

  // Unknown (no guest yet, no connection): nothing to say about the account.
  if (state === null || state === 'loading') return null;
  return (
    <section aria-labelledby="account-h" className="account" data-testid="account">
      <h2 id="account-h">{t('ui.account.title')}</h2>
      {state === 'guest' && (
        <>
          <p>{t('ui.account.guest')}</p>
          <Button data-testid="account-link" onClick={() => setState('linking')}>
            {t('ui.account.link')}
          </Button>
        </>
      )}
      {state === 'linking' && (
        <LinkEmail
          api={api}
          onLinked={() => setState('linked')}
          onCancel={() => setState('guest')}
        />
      )}
      {(state === 'account' || state === 'linked') && (
        <>
          <p role="status" data-testid="account-linked">
            {t('ui.account.linked')}
          </p>
          {/* Only an account signs out: a guest would lose everything (UX v2 §4.3 item 7). */}
          <Button
            disabled={busy}
            data-testid="account-sign-out"
            onClick={() => {
              setBusy(true);
              void api.signOut().finally(() => void startOver(done));
            }}
          >
            {t('ui.account.signOut')}
          </Button>
        </>
      )}
      {state !== 'linking' &&
        (deleting ? (
          <DeleteAccount
            api={api}
            guest={state === 'guest'}
            onCancel={() => setDeleting(false)}
            {...(done === undefined ? {} : { done })}
          />
        ) : (
          <Button variant="text" data-testid="account-delete" onClick={() => setDeleting(true)}>
            {t('ui.account.delete')}
          </Button>
        ))}
    </section>
  );
}
