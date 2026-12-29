/**
 * First launch (#94, UX v2 §6.1, mockups M14, M14b): an in-app browser hint (D131), language, month and year of birth,
 * then the nick. Nothing reaches the server before the age step passes (decision 1): the guest sign-in of #69 is the
 * first request. The one exception is a session moved from another browser (decision 6): its code, sent instead of
 * the age answer, is the first request, and only the code is sent. The other is a player with an account (З1030): they
 * sign in from any step without an age answer. The server creates nobody on a sign-in (sign-up is off), an account
 * exists only past an age step, and its own 13–17 record holds here. Under 13 the player sees a neutral «not for you» screen (D320) and the device keeps only a «retry after» mark.
 */
import { callFromLocation, inviteFromUrl, reportBlocked } from '../net/invite.ts';
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { analytics } from '../analytics/instance.ts';
import { copyText } from '../app/copyText.ts';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { localeStore } from '../i18n/localeSettings.ts';
import { AuthError, signInAfterAgeStep } from '../net/guest.ts';
import { changeNick, type NickResult } from '../net/profile.ts';
import { claimSession, normalizeTransferCode } from '../net/sessionTransfer.ts';
import { readSessionMoved, takeSessionMoved } from '../net/sessionMoved.ts';
import {
  forgetEarlierPlayer,
  forgetLeft,
  leftSession,
  readSignedOut,
  takeSignedOut,
} from '../app/sessionCheck.ts';
import { deviceStorage, tabStorage } from '../app/storage.ts';
import { OPERATOR_EMAIL } from '../legal/links.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { Banner, Button, ContextButton, Icon } from '../ui/index.ts';
import { LinkEmail } from '../account/LinkEmail.tsx';
import { AcceptTerms } from '../legal/AcceptTerms.tsx';
import { AccountApi } from '../net/account.ts';
import { cancelSocial } from '../net/social.ts';
import { rememberAge } from '../push/ask.ts';
import { ageAllowed, markBlocked, minorUntil, yearChoices, type BirthMonth } from './age.ts';
import { externalBrowserUrl, isInAppBrowser } from './webview.ts';
import './onboarding.css';

type Step =
  | { readonly kind: 'webview' }
  | { readonly kind: 'lang' }
  | { readonly kind: 'claim' }
  | { readonly kind: 'age' }
  | { readonly kind: 'blocked'; readonly until: number }
  | { readonly kind: 'nick'; readonly nick: string | null }
  /**
   * issue 109, З1030: «Вже маєш акаунт? Увійти»; `back` is the step it was tapped on. From the nick step there is a guest
   * already, and it goes into the account (D165).
   */
  | { readonly kind: 'signIn'; readonly back: Step };

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const BRAND = 'Rollisle';

/** Place of each counted step in the progress dots (language, age, nick); the side steps show none. */
const STEP_DOT: Partial<Record<Step['kind'], number>> = { lang: 0, age: 1, nick: 2 };
const DOT_COUNT = 3;

/** Progress of the first-launch steps: decoration only, the heading names the step. */
export function StepDots({
  at,
  count = DOT_COUNT,
}: {
  readonly at: number;
  readonly count?: number;
}) {
  return (
    <p className="rl-onb-dots" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} className={i === at ? 'on' : i < at ? 'done' : undefined} />
      ))}
    </p>
  );
}

/** issue 100: the steps that texts-v1 §10 counts; their events wait on the device until consent. */
const COUNTED: Partial<Record<Step['kind'], 'lang' | 'age' | 'nick'>> = {
  lang: 'lang',
  age: 'age',
  nick: 'nick',
};

const NICK_ERROR: Record<Exclude<NickResult, { ok: true }>['error'], MessageKey> = {
  invalid: 'onb.nick.invalid',
  denied: 'onb.nick.denied',
  locked: 'onb.nick.locked',
  rate: 'onb.nick.rate',
  failed: 'ui.hub.noConnection',
};

/**
 * The «not for you» screen (M14b; safety audit r1 H4, D320): no age threshold and no retry date on screen, a line
 * for parents with the operator address. The app opens here until the mark passes; the one way out is a letter to
 * support for a wrong year (clarity audit r2 menus H1, D391).
 */
export function AgeBlocked() {
  const { t } = useI18n();
  // Scenario audit r2 group 7 L-9: the screen has a heading, and focus starts on it (it was a bare alert line).
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <main className="screen rl-onb" data-testid="age-blocked">
      <div className="rl-onb-bar" aria-hidden="true" />
      <p className="rl-onb-brand" aria-hidden="true">
        {BRAND}
      </p>
      <section className="rl-card rl-onb-card">
        <h1 className="rl-onb-blocked" ref={heading} tabIndex={-1}>
          {t('onb.age.blocked')}
        </h1>
        {/* Clarity audit r2 menus H1: the reason and a way out, still with no threshold and no date (D320). */}
        <p data-testid="age-reason">{t('onb.age.reason')}</p>
        <p>{t('onb.age.wrongYear')}</p>
        <a
          className="rl-cta rl-cta-md"
          href={`mailto:${OPERATOR_EMAIL}?subject=${encodeURIComponent(t('onb.age.subject'))}`}
          data-testid="age-write"
        >
          {t('ui.help.write')}
        </a>
        <p className="meta" data-testid="age-parents">
          {/* Safety audit r2 L6 (D342): the address opens the mail app, like «Допомога». */}
          {t('onb.age.parents', { email: '\u0000' })
            .split('\u0000')
            .map((part, i) => (
              <Fragment key={i}>
                {i > 0 && <a href={`mailto:${OPERATOR_EMAIL}`}>{OPERATOR_EMAIL}</a>}
                {part}
              </Fragment>
            ))}
        </p>
      </section>
    </main>
  );
}

export function Onboarding({
  onDone,
  checkInvite,
}: {
  /**
   * `returning`: the player came back with an account from another device (transfer code or sign-in): scenario audit
   * r3 group 3 L-6, «Вперше в такій грі?» is not asked again.
   */
  readonly onDone: (returning?: boolean) => void;
  /**
   * Scenario audit r1 group 4 M2: the app was opened by a `/c/` link; asked once past the age step, true when the link
   * is already used or closed (then a notice shows on the rest of the steps).
   */
  readonly checkInvite?: () => Promise<boolean>;
}) {
  const { t, locale } = useI18n();
  const [step, setStep] = useState<Step>(() =>
    isInAppBrowser(navigator.userAgent) ? { kind: 'webview' } : { kind: 'lang' },
  );
  const [birth, setBirth] = useState<{ month: number | null; year: number | null }>({
    month: null,
    year: null,
  });
  const [busy, setBusy] = useState(false);
  /** Why the age step's sign-in failed (З330: a server's refusal is not «Немає зв'язку»). */
  const [failed, setFailed] = useState<MessageKey | null>(null);
  /** З330: the browser's cookie brought this player back; the hub's first-game question was answered before. */
  const restored = useRef(false);
  // Scenario audit r2 group 7 L-2: «Далі» without a month or year said nothing; a press marks the empty field and takes
  // focus to it, whose label («Місяць», «Рік») tells what is missing.
  const [ageTried, setAgeTried] = useState(false);
  const monthRef = useRef<HTMLSelectElement>(null);
  const yearRef = useRef<HTMLSelectElement>(null);
  const [copied, setCopied] = useState<boolean | null>(null);
  const [custom, setCustom] = useState('');
  /** `typed`: the typed nick caused it, so the field is marked invalid (a failed «Інший» is not the field's fault). */
  const [nickError, setNickError] = useState<{ key: MessageKey; typed: boolean } | null>(null);
  const [code, setCode] = useState('');
  const [claimError, setClaimError] = useState<MessageKey | null>(null);
  // Group 3 H4: this browser's session was moved to another device by a transfer code.
  const [moved] = useState(() => readSessionMoved(tabStorage()));
  useEffect(() => {
    if (moved) takeSessionMoved(tabStorage());
  }, [moved]);
  // Scenario audit r2 group 6 H-1: the account was deleted or moved on another device (app/sessionCheck.ts).
  const [signedOut] = useState(() => readSignedOut(tabStorage()));
  useEffect(() => {
    if (signedOut) takeSignedOut(tabStorage());
  }, [signedOut]);
  // Leaving the sign-in ends a provider's flow still open in its window: otherwise it would sign the player in later, over
  // the new guest or past the under-13 screen (З1030).
  const signingIn = step.kind === 'signIn';
  useEffect(() => (signingIn ? cancelSocial : undefined), [signingIn]);
  // Each new step moves focus to its heading, so a screen reader announces the new screen (UX v2 §6.1).
  // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  const focusHeading = useCallback((el: HTMLHeadingElement | null) => el?.focus(), [step.kind]);
  // Hooks above the early return of the age refusal screen (D320): the nick step's guards against a double tap.
  const nickBusy = useRef(false);
  const nickDone = useRef(false);
  // StrictMode runs effects twice: the ref counts each shown step once.
  const shown = useRef<Step['kind'] | null>(null);
  useEffect(() => {
    const counted = COUNTED[step.kind];
    if (counted === undefined || shown.current === step.kind) return;
    shown.current = step.kind;
    analytics().track('onboarding_step', { step: counted, action: 'shown' });
  }, [step.kind]);

  const [inviteGone, setInviteGone] = useState(false);
  /** Scenario audit r1 group 1 L-4 (r2): a room link says, on each step, that a friend waits in a room. */
  const [toRoom] = useState(() => inviteFromUrl(location.pathname, location.search) !== null);
  // Scenario audit r4 group 4 L-5: a «Покликати друга» or rematch link (`/c/`) says so too.
  const [toCall] = useState(
    () => !toRoom && callFromLocation(location.pathname, location.search) !== null,
  );
  const roomWaits =
    toRoom || (toCall && !inviteGone) ? (
      <p className="meta" data-testid="onb-room-waits">
        {t(toRoom ? 'onb.roomWaits' : 'onb.callWaits')}
      </p>
    ) : null;
  const inviteAsked = useRef(false);
  useEffect(() => {
    if (step.kind !== 'nick' || checkInvite === undefined || inviteAsked.current) return;
    inviteAsked.current = true;
    void checkInvite().then((gone) => {
      if (gone) setInviteGone(true);
    });
  }, [step.kind, checkInvite]);

  if (step.kind === 'blocked') return <AgeBlocked />;

  const monthName = (m: number): string =>
    new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(2000, m - 1, 1));

  const submitAge = async (e?: FormEvent): Promise<void> => {
    e?.preventDefault();
    if (busy) return;
    if (birth.month === null || birth.year === null) {
      setAgeTried(true);
      (birth.month === null ? monthRef : yearRef).current?.focus();
      return;
    }
    const answer: BirthMonth = { year: birth.year, month: birth.month };
    const today = new Date();
    if (!ageAllowed(answer, today)) {
      // #99 decision 3, D148: the host of the invite learns only that someone cannot join; no body, nothing kept.
      const invite = inviteFromUrl(location.pathname, location.search)?.inviteId ?? null;
      if (invite !== null) reportBlocked(ENDPOINT, invite);
      // D244: under 13 the buffered events go, nothing of analytics stays, one anonymous counter is sent.
      analytics().ageBlocked();
      setStep({ kind: 'blocked', until: markBlocked(deviceStorage(), Date.now()) });
      return;
    }
    setBusy(true);
    setFailed(null);
    try {
      // Only the month the player turns 18 leaves the device, never the birth month (decision 3).
      const until = minorUntil(answer, today);
      let age = until;
      const nick = await signInAfterAgeStep(ENDPOINT, TOKENS, {
        locale,
        minorUntil: until,
        cookie: leftSession(deviceStorage()) ? 'drop' : 'restore',
        // З330: the player came back as they were. З370: a 13–17 answer is taken (guest.ts keepYounger); an older one
        // never lifts the server's 13–17 record, which holds here too.
        onRestored: (serverUntil) => {
          restored.current = true;
          age = serverUntil ?? until;
        },
      });
      forgetLeft(deviceStorage());
      // Issue 120 decision 7: the push card never shows by itself for 13–17.
      rememberAge(deviceStorage(), age);
      // D765: 13–17 are not asked about statistics; what the first steps kept goes now.
      if (age !== null) analytics().minor();
      analytics().track('onboarding_step', { step: 'age', action: 'done' });
      setStep({ kind: 'nick', nick });
    } catch (e) {
      // Only a refusal of the server is an AuthError; anything else means the server was not reached.
      setFailed(
        !(e instanceof AuthError)
          ? 'ui.hub.noConnection'
          : e.code === 429
            ? 'ui.room.tooManyGuests'
            : 'ui.account.providerFailed',
      );
    } finally {
      setBusy(false);
    }
  };

  /** True once the server took the change. `nickBusy` holds taps that come before `busy` renders (a double tap). */
  const editNick = async (request: { reroll: true } | { nick: string }): Promise<boolean> => {
    if (nickBusy.current) return false;
    nickBusy.current = true;
    setBusy(true);
    setNickError(null);
    try {
      const token = await TOKENS.get();
      const result: NickResult =
        token === null
          ? { ok: false, error: 'failed' }
          : await changeNick(ENDPOINT, token, request, locale);
      if (result.ok) {
        setStep({ kind: 'nick', nick: result.nick });
        setCustom('');
        return true;
      }
      setNickError({ key: NICK_ERROR[result.error], typed: 'nick' in request });
      return false;
    } finally {
      nickBusy.current = false;
      setBusy(false);
    }
  };

  // A guest moved here from another browser (D131) passed the age step there: the claim stands in for this
  // device's age answer and is its first request (decision 6).
  const submitClaim = async (e?: FormEvent): Promise<void> => {
    e?.preventDefault();
    if (busy || code.trim() === '') return;
    const normalized = normalizeTransferCode(code);
    if (normalized === null) {
      setClaimError('onb.claim.notFound');
      return;
    }
    setBusy(true);
    setClaimError(null);
    const result = await claimSession(ENDPOINT, normalized);
    setBusy(false);
    if (result.ok) {
      await TOKENS.set(result.token);
      onDone(true);
      return;
    }
    setClaimError(
      result.error === 'notFound'
        ? 'onb.claim.notFound'
        : result.error === 'rate'
          ? 'onb.claim.rate'
          : 'ui.hub.noConnection',
    );
  };

  // L6 of the persona playtest: one «Далі» on the nick step. A typed nick is saved first and the step ends only when the
  // server takes it; an empty field keeps the nick shown.
  const finishNick = async (e?: FormEvent): Promise<void> => {
    e?.preventDefault();
    if (nickBusy.current || nickDone.current) return;
    if (custom.trim() !== '' && !(await editNick({ nick: custom }))) return;
    nickDone.current = true;
    analytics().track('onboarding_step', { step: 'nick', action: 'done' });
    onDone(restored.current);
  };

  const dots = STEP_DOT[step.kind];

  return (
    <main className="screen rl-onb" data-testid="onboarding">
      <div className="rl-onb-bar" aria-hidden="true" />
      <p className="rl-onb-brand" aria-hidden="true">
        {BRAND}
      </p>
      {inviteGone && (
        <Banner tone="hint" role="status" testId="invite-gone">
          {t('ui.call.gone')}
        </Banner>
      )}
      {moved && (
        <Banner tone="hint" role="status" testId="session-moved">
          {t('onb.moved')}
        </Banner>
      )}
      {signedOut && !moved && (
        <Banner tone="hint" role="status" testId="session-signed-out">
          {t('onb.signedOut')}
        </Banner>
      )}
      {step.kind === 'webview' && (
        <section className="rl-card rl-onb-card" aria-labelledby="onb-webview">
          {roomWaits}
          <h1 id="onb-webview" className="rl-onb-title" tabIndex={-1} ref={focusHeading}>
            {t('onb.webview.title')}
          </h1>
          <p className="meta">{t('onb.webview.why')}</p>
          <ContextButton
            onClick={() => {
              const intent = externalBrowserUrl(navigator.userAgent, location.href);
              if (intent !== null) {
                location.href = intent;
                return;
              }
              void copyText(location.href).then(setCopied);
            }}
          >
            {t('onb.webview.open')}
          </ContextButton>
          {copied !== null && (
            <p role="status">{copied ? t('onb.webview.copied') : location.href}</p>
          )}
          <Button variant="text" onClick={() => setStep({ kind: 'lang' })}>
            {t('onb.webview.stay')}
          </Button>
        </section>
      )}

      {step.kind === 'lang' && (
        <section className="rl-card rl-onb-card" aria-labelledby="onb-lang">
          {dots !== undefined && <StepDots at={dots} />}
          {roomWaits}
          <h1 id="onb-lang" className="rl-onb-title" tabIndex={-1} ref={focusHeading}>
            {t('onb.lang.title')}
          </h1>
          {/* Menus clarity audit r1 M8: one language is ticked already and there is no «Далі»; a tap goes on. */}
          <p className="meta">{t('onb.lang.hint')}</p>
          <div className="rl-onb-choices">
            {(['uk', 'en'] as const).map((l) => (
              <Button
                key={l}
                aria-pressed={locale === l}
                onClick={() => {
                  localeStore().set(l);
                  analytics().track('onboarding_step', { step: 'lang', action: 'done' });
                  setStep({ kind: 'age' });
                }}
              >
                {t(`ui.settings.language.${l}`)}
                {locale === l && <Icon name="check" />}
              </Button>
            ))}
          </div>
          <Button
            variant="text"
            data-testid="onb-sign-in-first"
            onClick={() => {
              // The language on screen is the one chosen.
              localeStore().set(locale);
              analytics().track('onboarding_step', { step: 'lang', action: 'done' });
              setStep({ kind: 'signIn', back: step });
            }}
          >
            {t('onb.nick.login')}
          </Button>
        </section>
      )}

      {step.kind === 'claim' && (
        <form
          className="rl-card rl-onb-card"
          aria-labelledby="onb-claim"
          onSubmit={(e) => void submitClaim(e)}
        >
          <h1 id="onb-claim" className="rl-onb-title" tabIndex={-1} ref={focusHeading}>
            {t('onb.claim.title')}
          </h1>
          {/* Menus clarity audit r1 M6: where the code comes from. */}
          <p className="meta">{t('onb.claim.where')}</p>
          <label className="rl-onb-field">
            {t('onb.claim.code')}
            <input
              data-testid="transfer-input"
              value={code}
              maxLength={16}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-invalid={claimError !== null}
              aria-describedby={claimError !== null ? 'claim-error' : undefined}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          {claimError !== null && (
            <Banner tone="hint" role="alert" id="claim-error" testId="claim-error">
              {t(claimError)}
            </Banner>
          )}
          <ContextButton
            onClick={() => void submitClaim()}
            busy={busy}
            aria-disabled={code.trim() === '' || busy}
          >
            {t('onb.claim.submit')}
          </ContextButton>
          {/* The claim is this device's first request on this path (legal audit 22.12). */}
          <AcceptTerms />
          <Button variant="text" onClick={() => setStep({ kind: 'age' })}>
            {t('ui.room.back')}
          </Button>
        </form>
      )}

      {step.kind === 'age' && (
        <form
          className="rl-card rl-onb-card"
          aria-labelledby="onb-age"
          onSubmit={(e) => void submitAge(e)}
        >
          {dots !== undefined && <StepDots at={dots} />}
          {roomWaits}
          <h1 id="onb-age" className="rl-onb-title" tabIndex={-1} ref={focusHeading}>
            {t('onb.age.title')}
          </h1>
          {/* Menus clarity audit r1 M8: why the game asks (three readers were wary). */}
          <p className="meta">{t('onb.age.why')}</p>
          {/* UX v2 §6.1: two lists, not a wheel, so the keyboard and screen readers work as the platform does. They stay the
              platform's own lists (its picker on a phone) in a field drawn like the kit's Select (round 2, u1 M1). */}
          <div className="rl-onb-pair">
            <label className="rl-onb-field">
              {t('onb.age.month')}
              <span className="rl-onb-select">
                <select
                  data-testid="birth-month"
                  ref={monthRef}
                  aria-invalid={ageTried && birth.month === null ? true : undefined}
                  value={birth.month ?? ''}
                  onChange={(e) =>
                    setBirth((b) => ({
                      ...b,
                      month: e.target.value === '' ? null : Number(e.target.value),
                    }))
                  }
                >
                  <option value="" disabled>
                    {t('onb.age.month')}
                  </option>
                  {MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {monthName(m)}
                    </option>
                  ))}
                </select>
              </span>
            </label>
            <label className="rl-onb-field">
              {t('onb.age.year')}
              <span className="rl-onb-select">
                <select
                  data-testid="birth-year"
                  ref={yearRef}
                  aria-invalid={ageTried && birth.year === null ? true : undefined}
                  value={birth.year ?? ''}
                  onChange={(e) =>
                    setBirth((b) => ({
                      ...b,
                      year: e.target.value === '' ? null : Number(e.target.value),
                    }))
                  }
                >
                  <option value="" disabled>
                    {t('onb.age.year')}
                  </option>
                  {yearChoices(new Date()).map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </span>
            </label>
          </div>
          {failed !== null && (
            <Banner tone="hint" role="alert">
              {t(failed)}
            </Banner>
          )}
          <ContextButton
            onClick={() => void submitAge()}
            busy={busy}
            aria-disabled={birth.month === null || birth.year === null || busy}
          >
            {t('onb.next')}
          </ContextButton>
          {/* Legal audit 22.12 (privacy R2): «Далі» makes the guest, the first data to leave the device. */}
          <AcceptTerms />
          <div className="rl-onb-links">
            <Button variant="text" onClick={() => setStep({ kind: 'claim' })}>
              {t('onb.claim.open')}
            </Button>
            {/* Scenario audit r3 g6 L-1: the signed-out banner says «Увійди знову»; the age step had no way to. */}
            <Button
              variant="text"
              data-testid="onb-sign-in-age-step"
              onClick={() => setStep({ kind: 'signIn', back: step })}
            >
              {t('onb.nick.login')}
            </Button>
          </div>
        </form>
      )}

      {step.kind === 'nick' && (
        <form
          className="rl-card rl-onb-card"
          aria-labelledby="onb-nick"
          onSubmit={(e) => void finishNick(e)}
        >
          {dots !== undefined && <StepDots at={dots} />}
          {roomWaits}
          <h1 id="onb-nick" className="rl-onb-title" tabIndex={-1} ref={focusHeading}>
            {t('onb.nick.title')}
          </h1>
          <div className="rl-onb-nick-row">
            {step.nick !== null && (
              <p className="rl-onb-token" data-testid="nick" aria-live="polite">
                {step.nick}
              </p>
            )}
            <Button disabled={busy} onClick={() => void editNick({ reroll: true })}>
              <Icon name="dice" />
              {t('onb.nick.reroll')}
            </Button>
          </div>
          <label className="rl-onb-field">
            {t('onb.nick.custom')}
            <input
              data-testid="nick-input"
              value={custom}
              maxLength={32}
              autoComplete="off"
              aria-invalid={nickError?.typed === true}
              aria-describedby={nickError?.typed === true ? 'nick-error' : undefined}
              onChange={(e) => {
                setCustom(e.target.value);
                setNickError(null);
              }}
            />
          </label>
          {nickError !== null && (
            <Banner tone="hint" role="alert" id="nick-error" testId="nick-error">
              {t(nickError.key)}
            </Banner>
          )}
          <ContextButton busy={busy} onClick={() => void finishNick()}>
            {t('onb.next')}
          </ContextButton>
          <Button
            variant="text"
            data-testid="onb-sign-in"
            onClick={() => setStep({ kind: 'signIn', back: step })}
          >
            {t('onb.nick.login')}
          </Button>
        </form>
      )}

      {step.kind === 'signIn' && (
        <section className="rl-card rl-onb-card" aria-labelledby="onb-sign-in">
          <h1 id="onb-sign-in" className="rl-onb-title" tabIndex={-1} ref={focusHeading}>
            {t('ui.account.signInTitle')}
          </h1>
          <LinkEmail
            api={new AccountApi(ENDPOINT, TOKENS)}
            mode="signIn"
            noGuest={step.back.kind !== 'nick'}
            onLinked={() => {
              if (step.back.kind !== 'nick') {
                // No age step ran here: the account's own record on the server decides (З1030).
                forgetEarlierPlayer(deviceStorage());
              }
              analytics().track('onboarding_step', { step: 'nick', action: 'skip' });
              onDone(true);
            }}
            onCancel={() => setStep(step.back)}
          />
          {step.back.kind !== 'nick' && (
            <>
              <Button
                variant="text"
                data-testid="onb-sign-in-start"
                onClick={() => setStep({ kind: 'age' })}
              >
                {t('onb.signIn.start')}
              </Button>
              {/* The email or the provider's sign-in is this device's first request on this path. */}
              <AcceptTerms />
            </>
          )}
        </section>
      )}
    </main>
  );
}
