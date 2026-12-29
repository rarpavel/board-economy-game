// First import: tokens.css declares the cascade layer order before any other stylesheet (UI redesign stage 0).
import './design/tokens.css';
import { StrictMode, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { CrashBoundary } from './app/CrashBoundary.tsx';
import { Gate } from './app/Gate.tsx';
import { OldBrowserBanner } from './app/OldBrowserBanner.tsx';
import { startClientSentry } from './app/sentry.ts';
import { I18nProvider } from './i18n/I18nProvider.tsx';
import { loadLocale, useShownLocale } from './i18n/loadLocale.ts';
import { localeStore, resolveLocale } from './i18n/localeSettings.ts';
import { listenInstall } from './push/install.ts';
import { PushWorker } from './push/PushWorker.tsx';
import { ENDPOINT, TOKENS } from './app/endpoint.ts';
import { deviceStorage, tabStorage } from './app/storage.ts';
import { hasAppSignIn } from './app/nativeApp.ts';
import { AccountApi } from './net/account.ts';
import { listenAppReturn } from './net/appSocial.ts';
import { resumeSocialReturn } from './net/social.ts';
import { markOnboarded } from './onboarding/state.ts';
import { applyTextScale, textScale, useTextScale } from './settings/textScale.ts';
import { applyTheme, tellShell, themeIsDark, useThemeIsDark } from './settings/theme.ts';
import '@fontsource-variable/manrope';
import '@fontsource-variable/unbounded';
import { forgetEarlierPlayer } from './app/sessionCheck.ts';
import './app/app.css';

/** #93: the language follows Settings (or the system) and switches the whole app at once. */
function Root() {
  const locale = useShownLocale();
  // Issue 107: «Розмір тексту» scales the root font size (all UI type is in rem), on every screen incl. onboarding.
  const scale = useTextScale();
  useLayoutEffect(() => applyTextScale(scale, document.documentElement), [scale]);
  const dark = useThemeIsDark();
  useLayoutEffect(() => applyTheme(dark), [dark]);
  return (
    <I18nProvider locale={locale}>
      <OldBrowserBanner />
      <PushWorker />
      <CrashBoundary>
        <Gate />
      </CrashBoundary>
    </I18nProvider>
  );
}

// issue 74: off unless the build has a DSN (a build-time constant: without it the SDK chunk is not even emitted).
if (import.meta.env.VITE_SENTRY_DSN) {
  startClientSentry(
    import.meta.env.VITE_SENTRY_DSN,
    import.meta.env.VITE_RELEASE,
    () => import('./app/sentry-sdk.ts'),
  );
}

// З800: the browser may offer the install before the first render.
listenInstall();

// The saved scale before the first paint, so a reload does not jump from 100 %.
applyTextScale(textScale(), document.documentElement);
applyTheme(themeIsDark());
tellShell();
const root = document.getElementById('root');
if (root === null) throw new Error('#root is missing in index.html');
// An app shell's way back from Google, when no screen waits for it any more: start again as that player.
if (hasAppSignIn(navigator.userAgent)) {
  listenAppReturn(new AccountApi(ENDPOINT, TOKENS), (r) => {
    if (r === 'signedIn') forgetEarlierPlayer(deviceStorage());
    markOnboarded(deviceStorage());
    location.replace('/');
  });
}
// Issue 109: a provider flow that ran in this window (its popup was blocked) left its result; claim it before the app
// reads the token. A sign-in reaches an account, so onboarding is over on this device.
const socialReturn = resumeSocialReturn(new AccountApi(ENDPOINT, TOKENS), tabStorage())
  .then((r) => {
    if (r !== 'signedIn') return;
    forgetEarlierPlayer(deviceStorage());
    markOnboarded(deviceStorage());
  })
  .catch(() => undefined);
// З781: an English player's texts are a file of their own, and the first screen waits for it.
const texts = loadLocale(resolveLocale(localeStore().get(), navigator.languages));
Promise.all([texts, socialReturn]).then(
  () => {
    createRoot(root).render(
      <StrictMode>
        <Root />
      </StrictMode>,
    );
  },
  // index.html's splash says so in the player's language, with a reload button.
  () => window.dispatchEvent(new Event('rl-boot-fail')),
);
