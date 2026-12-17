import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import { detectLocale } from './i18n/i18n.ts';
import { I18nProvider } from './i18n/I18nProvider.tsx';
import '@fontsource-variable/manrope';
import '@fontsource-variable/unbounded';
import './design/tokens.css';
import './app/app.css';

const root = document.getElementById('root');
if (root === null) throw new Error('#root is missing in index.html');
createRoot(root).render(
  <StrictMode>
    <I18nProvider locale={detectLocale(navigator.languages)}>
      <App />
    </I18nProvider>
  </StrictMode>,
);
