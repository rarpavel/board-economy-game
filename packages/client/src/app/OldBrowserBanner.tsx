/**
 * issue 128 decision 3: a dismissible note on a browser below the supported floor; it never blocks play. In our own app
 * it speaks of the app and comes back at the next launch (spec §25 З761): there the player cannot update the browser.
 */
import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Button } from '../ui/index.ts';
import { isAppTooOld } from './appUpdate.ts';
import { isOutdated } from './browser-support.ts';
import { deviceStorage } from './storage.ts';

const DISMISSED = 'rl.oldBrowserDismissed';

export function OldBrowserBanner({ userAgent = navigator.userAgent }: { userAgent?: string }) {
  const { t } = useI18n();
  const app = isAppTooOld(userAgent);
  const [shown, setShown] = useState(
    () => app || (isOutdated(userAgent) && deviceStorage().getItem(DISMISSED) === null),
  );
  if (!shown) return null;
  return (
    <div className="rl-old-browser" role="status" data-testid="old-browser">
      <span>{t(app ? 'ui.appOld.text' : 'ui.oldBrowser.text')}</span>
      <Button
        onClick={() => {
          setShown(false);
          if (app) return;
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
