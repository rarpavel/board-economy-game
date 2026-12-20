/**
 * Settings → «Рівень ботів» (#97 spec decision 4, UX v2 §4.4): «Авто за результатом» or a fixed level. Hidden until
 * the server answers for this player (no session, no connection, no database). While locked the ladder still moves
 * on the server, so «Авто» returns to the earned level.
 */
import { useEffect, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import {
  BOT_LEVELS,
  loadBotLevel,
  setBotLevelLock,
  type BotLevel,
  type BotLevelView,
} from '../net/botLevel.ts';

const AUTO = 'auto';
const CHOICES: readonly (typeof AUTO | BotLevel)[] = [AUTO, ...BOT_LEVELS];

export function BotLevelSetting({ fetchFn = fetch }: { readonly fetchFn?: typeof fetch }) {
  const { t } = useI18n();
  const [view, setView] = useState<BotLevelView | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void loadBotLevel(ENDPOINT, TOKENS, fetchFn).then((v) => {
      if (live) setView(v);
    });
    return () => {
      live = false;
    };
  }, [fetchFn]);

  if (view === null) return null;

  const pick = async (value: string): Promise<void> => {
    const lock = BOT_LEVELS.find((l) => l === value) ?? null;
    setBusy(true);
    const next = await setBotLevelLock(ENDPOINT, TOKENS, lock, fetchFn);
    setBusy(false);
    if (next !== null) setView(next);
  };

  return (
    <div className="settings-group" data-testid="bot-level-setting">
      <label>
        {t('ui.settings.botLevel')}{' '}
        <select
          value={view.lock ?? AUTO}
          disabled={busy}
          onChange={(e) => void pick(e.currentTarget.value)}
        >
          {CHOICES.map((v) => (
            <option key={v} value={v}>
              {t(`ui.settings.botLevel.${v}` as MessageKey)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
