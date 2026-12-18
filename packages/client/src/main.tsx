import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CrashBoundary } from './app/CrashBoundary.tsx';
import { Gate } from './app/Gate.tsx';
import { OldBrowserBanner } from './app/OldBrowserBanner.tsx';
import { startClientSentry } from './app/sentry.ts';
import { I18nProvider } from './i18n/I18nProvider.tsx';
import { resolveLocale, useLocaleChoice } from './i18n/localeSettings.ts';
import { PushWorker } from './push/PushWorker.tsx';
import '@fontsource-variable/manrope';
import '@fontsource-variable/unbounded';
import './design/tokens.css';
import './app/app.css';

/** #93: the language follows Settings (or the system) and switches the whole app at once. */
function Root() {
  const choice = useLocaleChoice();
  return (
    <I18nProvider locale={resolveLocale(choice, navigator.languages)}>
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

const root = document.getElementById('root');
if (root === null) throw new Error('#root is missing in index.html');
createRoot(root).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
