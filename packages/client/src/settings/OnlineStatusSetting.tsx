/**
 * Settings → «Показувати, що я в мережі» (issue 110 decision 6, D183). Absent for 13–17 (spec 121 decision 5: status off
 * and the row gone) and until the server answers for this player.
 */
import { useEffect, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { loadPolicy, showOnline } from '../net/me.ts';

export function OnlineStatusSetting({ fetchFn = fetch }: { readonly fetchFn?: typeof fetch }) {
  const { t } = useI18n();
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      const policy = await loadPolicy(ENDPOINT, TOKENS, fetchFn);
      if (policy === null || policy.onlineLocked) return;
      const show = await showOnline(ENDPOINT, TOKENS, undefined, fetchFn);
      if (live) setOn(show);
    })();
    return () => {
      live = false;
    };
  }, [fetchFn]);

  if (on === null) return null;
  return (
    <div className="settings-group" data-testid="online-setting">
      <label>
        <input
          type="checkbox"
          checked={on}
          disabled={busy}
          onChange={(e) => {
            const next = e.currentTarget.checked;
            setBusy(true);
            void showOnline(ENDPOINT, TOKENS, next, fetchFn).then((saved) => {
              setBusy(false);
              if (saved !== null) setOn(saved);
            });
          }}
        />{' '}
        {t('ui.settings.showOnline')}
      </label>
    </div>
  );
}
