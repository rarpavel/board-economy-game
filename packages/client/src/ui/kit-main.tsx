/** Entry of `ui-kit.html` (dev and e2e only, not in the production build). */
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import '@fontsource-variable/unbounded';
import '../design/tokens.css';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Kit } from './Kit.tsx';

const root = document.getElementById('root');
if (root !== null) {
  createRoot(root).render(
    <I18nProvider locale="uk">
      <Kit />
    </I18nProvider>,
  );
}
