/**
 * «Прив'язка входу» by email (issue 109 decision 2, UX v2 §4.3, §5 step 2, D131: a 6-digit code, never a link). Three steps:
 * address → code → done; when the address already has an account, «Цей вхід уже має акаунт…» with «Продовжити»
 * (the guest is merged into it, D165) and «Скасувати». The server decides everything; this only walks the steps.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ENDPOINT } from '../app/endpoint.ts';
import { hasAppSignIn, isNativeApp } from '../app/nativeApp.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { MessageKey } from '../i18n/i18n.ts';
import {
  OTP_PATTERN,
  plausibleEmail,
  type AccountApi,
  type SocialProvider,
  type SocialResult,
} from '../net/account.ts';
import { runSocial as runSocialFlow } from '../net/social.ts';
import { Button, ContextButton } from '../ui/index.ts';
import './account.css';
import { SocialButtons, socialLine, useSocialProviders, type RunSocial } from './SocialButtons.tsx';

export interface LinkEmailProps {
  readonly api: AccountApi;
  /** The player has an account now (linked or merged): the caller goes back to what needed it. */
  /** `email`: the address just linked by code (scenario audit r2 group 6 L1); absent after a social login. */
  readonly onLinked: (email?: string) => void;
  readonly onCancel: () => void;
  /** `signIn`: a fresh device signs in to an existing account (the code goes straight to the sign-in). */
  readonly mode?: 'link' | 'signIn';
  /** `signIn` with no guest on this device yet (З1030): what to do without an account is to start playing. */
  readonly noGuest?: boolean;
  /** Google, Apple, Discord on offer; default: what the server lists (`/api/config`). */
  readonly providers?: readonly SocialProvider[];
  /** Injected in tests: runs one provider flow. */
  readonly runSocial?: RunSocial;
}

type Step = 'email' | 'code' | 'exists';

export function LinkEmail({
  api,
  onLinked,
  onCancel,
  mode = 'link',
  noGuest = false,
  providers: given,
  runSocial,
}: LinkEmailProps) {
  const { t } = useI18n();
  const id = useId();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<MessageKey | null>(null);
  const providers = useSocialProviders(given);
  /** «Цей вхід уже має акаунт» came from this provider (null: from the email code). */
  const [existsVia, setExistsVia] = useState<SocialProvider | null>(null);
  const codeRef = useRef<HTMLFormElement>(null);
  // g6 F1-M2 and clarity H4: on a phone each step (its «Скасувати» too) can open under the bottom bar.
  useEffect(() => {
    codeRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [step]);

  // A provider flow does not lock the steps: the player may close its popup, and a new tap replaces it.
  const socialStart = (): void => {
    setLine(null);
  };
  const socialDone = (r: SocialResult, p: SocialProvider): void => {
    setBusy(false);
    if (r === 'linked' || r === 'signedIn') return onLinked();
    if (r === 'exists') {
      setExistsVia(p);
      setStep('exists');
      return;
    }
    setLine(noGuest && r === 'noAccount' ? 'onb.signIn.noAccount' : socialLine(r));
  };

  /** `again`: «Надіслати ще раз» on the code step (g6 F1-M1) keeps the step and says the code went. */
  const send = async (e?: FormEvent, again = false): Promise<void> => {
    e?.preventDefault();
    const address = email.trim().toLowerCase();
    if (busy || !plausibleEmail(address)) return;
    setBusy(true);
    setLine(null);
    const r = mode === 'signIn' ? await api.sendSignInCode(address) : await api.linkEmail(address);
    setBusy(false);
    if (r === 'sent') {
      setEmail(address);
      setOtp('');
      setStep('code');
      if (again) setLine('ui.account.codeResent');
    } else if (r === 'notGuest') onLinked();
    else
      setLine(
        r === 'rateLimited'
          ? 'ui.account.tooMany'
          : r === 'unavailable'
            ? 'ui.account.unavailable'
            : 'ui.hub.noConnection',
      );
  };

  const confirm = async (e?: FormEvent): Promise<void> => {
    e?.preventDefault();
    if (busy || !OTP_PATTERN.test(otp)) return;
    if (mode === 'signIn') return merge();
    setBusy(true);
    setLine(null);
    const r = await api.verify(email, otp);
    setBusy(false);
    if (r === 'linked') return onLinked(email);
    if (r === 'accountExists') return setStep('exists');
    if (r === 'taken') {
      // The address got an account between the steps: the next code is a sign-in code.
      setStep('email');
      return;
    }
    setLine(
      r === 'invalidOtp'
        ? 'ui.account.badCode'
        : r === 'rateLimited'
          ? 'ui.account.tooMany'
          : 'ui.hub.noConnection',
    );
  };

  const merge = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setLine(null);
    const r = await api.mergeInto(email, otp);
    setBusy(false);
    if (r === 'merged') return onLinked(email);
    setLine(
      r === 'inMatch'
        ? 'ui.account.inMatch'
        : r === 'invalidOtp'
          ? 'ui.account.badCode'
          : r === 'rateLimited'
            ? 'ui.account.tooMany'
            : 'ui.hub.noConnection',
    );
  };

  const status = (
    <p id={`${id}-line`} role="status" data-testid="link-line">
      {line === null ? '' : t(line)}
    </p>
  );

  if (step === 'exists')
    return (
      <div className="link-email rl-link" data-testid="link-exists">
        <p>{t('ui.account.exists')}</p>
        {status}
        <ContextButton
          busy={busy}
          onClick={() => {
            if (existsVia === null) return void merge();
            // The same provider again, as a sign-in: the server merges the guest into its account (D165).
            const via = existsVia;
            socialStart();
            void (runSocial ?? runSocialFlow)(api, ENDPOINT, via, 'signIn').then((r) =>
              socialDone(r, via),
            );
          }}
          data-testid="link-continue"
        >
          {t('ui.account.continue')}
        </ContextButton>
        <Button variant="text" onClick={onCancel} data-testid="link-cancel">
          {t('ui.shop.cancel')}
        </Button>
      </div>
    );

  if (step === 'code')
    return (
      <form
        ref={codeRef}
        className="link-email rl-link"
        onSubmit={(e) => void confirm(e)}
        data-testid="link-code-step"
      >
        <p className="meta">{t('ui.account.codeSent', { email })}</p>
        {/* The server never says whether an address has an account, so this line always shows. */}
        {noGuest && (
          <p className="meta" data-testid="link-no-mail">
            {t('onb.signIn.noMail')}
          </p>
        )}
        <label className="rl-link-field">
          {t('ui.account.code')}{' '}
          <input
            data-testid="link-code"
            value={otp}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            aria-describedby={`${id}-line`}
            onChange={(e) => {
              setOtp(e.currentTarget.value.replace(/\D/g, ''));
              setLine(null);
            }}
          />
        </label>
        {status}
        <ContextButton
          busy={busy}
          disabled={busy || !OTP_PATTERN.test(otp)}
          onClick={() => void confirm()}
          data-testid="link-confirm"
        >
          {t('ui.account.confirm')}
        </ContextButton>
        <Button
          variant="text"
          disabled={busy}
          onClick={() => void send(undefined, true)}
          data-testid="link-resend"
        >
          {t('ui.account.resend')}
        </Button>
        <Button
          variant="text"
          onClick={() => {
            setStep('email');
            setLine(null);
          }}
          data-testid="link-other"
        >
          {t('ui.account.otherEmail')}
        </Button>
      </form>
    );

  return (
    <form
      ref={codeRef}
      className="link-email rl-link"
      onSubmit={(e) => void send(e)}
      data-testid="link-email-step"
    >
      <SocialButtons
        api={api}
        providers={providers}
        intent={mode === 'signIn' ? 'signIn' : 'link'}
        disabled={busy}
        onStart={socialStart}
        onResult={socialDone}
        {...(runSocial === undefined ? {} : { run: runSocial })}
      />
      {providers.length > 0 && <p className="rl-link-or">{t('ui.account.orEmail')}</p>}
      {/* Scenario audit r2 group 6 L2: why the email, and that a 6-digit code comes. */}
      {mode === 'link' && (
        <p className="meta" data-testid="link-email-why">
          {t('ui.account.linkWhy')}
        </p>
      )}
      {/* ADR 0010, З515: an account linked by Google alone has no email code; a shell before 1.1 says where its way in is. */}
      {mode === 'signIn' &&
        isNativeApp(navigator.userAgent) &&
        !hasAppSignIn(navigator.userAgent) && (
          <p className="meta" data-testid="link-app-google">
            {t('ui.account.appGoogle')}
          </p>
        )}
      <label className="rl-link-field">
        {t('ui.account.email')}{' '}
        <input
          data-testid="link-email"
          type="email"
          value={email}
          autoComplete="email"
          maxLength={254}
          aria-describedby={`${id}-line`}
          onChange={(e) => {
            setEmail(e.currentTarget.value);
            setLine(null);
          }}
        />
      </label>
      {status}
      <ContextButton
        busy={busy}
        disabled={busy || !plausibleEmail(email.trim())}
        onClick={() => void send()}
        data-testid="link-send"
      >
        {t('ui.account.sendCode')}
      </ContextButton>
      <Button variant="text" onClick={onCancel} data-testid="link-cancel">
        {t('ui.shop.cancel')}
      </Button>
    </form>
  );
}
