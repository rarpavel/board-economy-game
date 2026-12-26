/**
 * «Профіль → Акаунт» (UX v2 §4.3 items 2 and 7, issue 109 decision 7): a guest sees «Ти граєш як гість…» and «Прив'язати»,
 * which opens the email code steps here; an account sees «Вхід прив'язано» and «Вийти». «Видалити акаунт» for
 * both (spec §16а). Google, Apple and Discord: a guest finds them in «Прив'язати»; an account sees «Способи входу», each
 * provider the server offers with «Прив'язано» or «Прив'язати» (UX v2 §4.3 item 7).
 */
import { useEffect, useRef, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { AccountApi, type SocialProvider, type SocialResult } from '../net/account.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { PROVIDER_NAMES } from '../net/social.ts';
import { Button, Icon } from '../ui/index.ts';
import './account.css';
import { DeleteAccount, startOver } from './DeleteAccount.tsx';
import { LinkEmail } from './LinkEmail.tsx';
import { TransferSession } from '../settings/TransferSession.tsx';
import { SocialButtons, socialLine, useSocialProviders, type RunSocial } from './SocialButtons.tsx';

export interface AccountSectionProps {
  /** Injected in tests. */
  readonly api?: AccountApi;
  /** Injected in tests: what happens once this device forgets the player (default: reload into onboarding). */
  readonly done?: () => void;
  /** Injected in tests: the providers on offer and the flow that runs one. */
  readonly providers?: readonly SocialProvider[];
  readonly runSocial?: RunSocial;
  /**
   * Opened from the hub banner «Прив'язати вхід» (scenario audit g6 F1-H1): the block scrolls into view and a guest
   * starts on the linking steps.
   */
  readonly focus?: boolean;
  /** The account changed under this screen (linked or merged, g6 F4-M1): the caller rereads the nick. */
  readonly onAccountChange?: () => void;
}

type State = 'loading' | 'guest' | 'linking' | 'account' | 'linked' | null;

export function AccountSection({
  api: given,
  done,
  providers: offered,
  runSocial,
  focus = false,
  onAccountChange,
}: AccountSectionProps) {
  const { t } = useI18n();
  const [api] = useState(() => given ?? new AccountApi(ENDPOINT, TOKENS));
  const [state, setState] = useState<State>('loading');
  /** «Видалити акаунт» is open (for a guest too, spec §16а). */
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const providers = useSocialProviders(offered);
  /** The account's linked providers (null: not known yet). */
  const [linked, setLinked] = useState<ReadonlySet<string> | null>(null);
  const [line, setLine] = useState<MessageKey | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportLine, setExportLine] = useState<MessageKey | null>(null);
  const isAccount = state === 'account' || state === 'linked';
  const ref = useRef<HTMLElement>(null);
  const focused = useRef(false);

  // F1-H1: once the block knows the player, a banner tap lands on it (a guest straight on the email field).
  useEffect(() => {
    if (!focus || focused.current || state === 'loading' || state === null) return;
    focused.current = true;
    if (state === 'guest') setState('linking');
    ref.current?.scrollIntoView?.({ block: 'start' });
  }, [focus, state]);

  /** Scenario audit r2 group 6 L1: which email the login is linked to. */
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    if (!isAccount) return;
    let live = true;
    void api.linkedProviders().then((set) => {
      if (live) setLinked(set);
    });

    return () => {
      live = false;
    };
  }, [api, isAccount]);

  const linkDone = (r: SocialResult): void => {
    if (r === 'linked') {
      void api.linkedProviders().then(setLinked);
      return;
    }
    setLine(socialLine(r));
  };

  useEffect(() => {
    let live = true;
    void api.isGuest().then((guest) => {
      if (!live) return;
      setState(guest === null ? null : guest ? 'guest' : 'account');
      // The same session answer names the account's email (no second request); an `api` stand-in may lack it.
      const known: unknown = (api as { readonly email?: unknown }).email;
      if (guest === false && typeof known === 'string') setEmail(known);
    });
    return () => {
      live = false;
    };
  }, [api]);

  // Unknown (no guest yet, no connection): nothing to say about the account.
  if (state === null || state === 'loading') return null;
  return (
    <section
      ref={ref}
      aria-labelledby="account-h"
      className="account rl-account"
      data-testid="account"
    >
      <h2 id="account-h" className="rl-account-head">
        <Icon name="key" />
        {t('ui.account.title')}
      </h2>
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
          {...(offered === undefined ? {} : { providers: offered })}
          {...(runSocial === undefined ? {} : { runSocial })}
          onLinked={(address) => {
            setState('linked');
            if (address !== undefined) setEmail(address);
            onAccountChange?.();
          }}
          onCancel={() => setState('guest')}
        />
      )}
      {(state === 'account' || state === 'linked') && (
        <>
          <p role="status" className="rl-account-state" data-testid="account-linked">
            <Icon name="check" />
            {t('ui.account.linked')}
          </p>
          {email !== null && (
            <p className="meta" data-testid="account-email">
              {t('ui.account.linkedTo', { email })}
            </p>
          )}
          {providers.length > 0 && linked !== null && (
            <div data-testid="account-methods">
              <h3>{t('ui.account.methods')}</h3>
              <ul className="account-methods rl-account-methods">
                {providers
                  .filter((p) => linked.has(p))
                  .map((p) => (
                    <li key={p} data-testid={`method-${p}`}>
                      <Icon name="check" />
                      {PROVIDER_NAMES[p]} · {t('ui.account.methodLinked')}
                    </li>
                  ))}
              </ul>
              <SocialButtons
                api={api}
                providers={providers.filter((p) => !linked.has(p))}
                intent="link"
                disabled={busy}
                onStart={() => setLine(null)}
                onResult={linkDone}
                {...(runSocial === undefined ? {} : { run: runSocial })}
              />
              <p role="status" data-testid="methods-line">
                {line === null ? '' : t(line)}
              </p>
            </div>
          )}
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
      {/* F3-H2: moving the game to another device is an account matter; it stays in «Налаштування» too. */}
      {state !== 'linking' && <TransferSession />}
      {/* D338: a copy of the player's data for every way in (support cannot recognise a guest by email). */}
      {state !== 'linking' && (
        <>
          <Button
            variant="text"
            disabled={exporting}
            data-testid="account-export"
            onClick={() => {
              setExporting(true);
              setExportLine(null);
              void api
                .exportData()
                .then((blob) => {
                  if (blob === null) return setExportLine('ui.account.exportFailed');
                  const href = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = href;
                  a.download = 'rollisle-data.json';
                  // In the page and revoked a moment later: Safari and in-app browsers lose a download otherwise.
                  document.body.append(a);
                  a.click();
                  a.remove();
                  setTimeout(() => URL.revokeObjectURL(href), 10_000);
                })
                .finally(() => setExporting(false));
            }}
          >
            {t('ui.account.export')}
          </Button>
          <p role="status" data-testid="export-line">
            {exportLine === null ? '' : t(exportLine)}
          </p>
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
