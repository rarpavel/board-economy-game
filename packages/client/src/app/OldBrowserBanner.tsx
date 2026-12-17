/** issue 128 decision 3: a dismissible note on a browser below the supported floor; it never blocks play. */
import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Button } from '../ui/index.ts';
import { isOutdated } from './browser-support.ts';
import { deviceStorage } from './storage.ts';

const DISMISSED = 'rl.oldBrowserDismissed';

export function OldBrowserBanner({ userAgent = navigator.userAgent }: { userAgent?: string }) {
  const { t } = useI18n();
  const [shown, setShown] = useState(
    () => isOutdated(userAgent) && deviceStorage().getItem(DISMISSED) === null,
  );
  if (!shown) return null;
  return (
    <div className="rl-old-browser" role="status" data-testid="old-browser">
      <span>{t('ui.oldBrowser.text')}</span>
      <Button
        onClick={() => {
          setShown(false);
          try {
            deviceStorage().setItem(DISMISSED, '1');
          } catch {
            // A full or blocked storage: dismissed for this visit only.
          }
        }}
      >
        {t('ui.oldBrowser.dismiss')}
      </Button>
    </div>
  );
}
