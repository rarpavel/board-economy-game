import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Gate } from './app/Gate.tsx';
import { I18nProvider } from './i18n/I18nProvider.tsx';
import { resolveLocale, useLocaleChoice } from './i18n/localeSettings.ts';
import '@fontsource-variable/manrope';
import '@fontsource-variable/unbounded';
import './design/tokens.css';
import './app/app.css';

/** #93: the language follows Settings (or the system) and switches the whole app at once. */
function Root() {
  const choice = useLocaleChoice();
  return (
    <I18nProvider locale={resolveLocale(choice, navigator.languages)}>
      <Gate />
    </I18nProvider>
  );
}

const root = document.getElementById('root');
if (root === null) throw new Error('#root is missing in index.html');
createRoot(root).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
