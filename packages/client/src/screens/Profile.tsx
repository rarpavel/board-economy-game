/**
 * «Профіль» from the hub (issue 116 decision 4): «Вигляд» (D182, issue 112 decision 4) with the tabs Рамка / Титул /
 * Колір фішки / Кубики, a preview of the avatar with the frame ring and the title under it, and «Обрати»; then the
 * weekly goals (issue 114) and the achievements (issue 113). «Акаунт» (issue 109) closes the screen; level and history join with their APIs. «Назад» and Esc go to the hub.
 */
import { onTablistKey, tabIndexOf } from '../ui/tablist.ts';
import { useCallback, useEffect, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { equipItem, loadWardrobe, type Wardrobe } from '../net/appearance.ts';
import { forgetUnowned } from '../skin/roomSkin.ts';
import {
  APPEARANCE_TABS,
  wardrobeRows,
  wornName,
  type AppearanceTab,
  type WardrobeRow,
} from '../profile/wardrobe.ts';
import { Avatar, Button } from '../ui/index.ts';
import { loadAchievements, type AchievementView } from '../net/achievements.ts';
import { Achievements } from '../profile/Achievements.tsx';
import { loadGoals, replaceGoal, type GoalsView } from '../net/goals.ts';
import { Goals } from '../profile/Goals.tsx';
import { AccountSection } from '../account/AccountSection.tsx';

export interface ProfileProps {
  readonly onBack: () => void;
  /** Tests pass a fetch; the app uses the global one. */
  readonly fetchFn?: typeof fetch;
}

export function Profile({ onBack, fetchFn = fetch }: ProfileProps) {
  const { t, locale } = useI18n();
  const [wardrobe, setWardrobe] = useState<Wardrobe | null | 'loading'>('loading');
  const [tab, setTab] = useState<AppearanceTab>('frame');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [achievements, setAchievements] = useState<AchievementView[] | null>(null);
  const [goals, setGoals] = useState<GoalsView | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  useEffect(() => {
    let live = true;
    void TOKENS.get().then(async (token) => {
      if (token === null) {
        if (live) setWardrobe(null);
        return;
      }
      const [w, a, g] = await Promise.all([
        loadWardrobe(ENDPOINT, token, fetchFn),
        loadAchievements(ENDPOINT, token, fetchFn),
        loadGoals(ENDPOINT, token, fetchFn),
      ]);
      if (!live) return;
      // A refunded field stops being the field of the player's rooms (UX v2 «Повернення коштів»).
      if (w !== null) forgetUnowned(w.owned);
      setWardrobe(w);
      setAchievements(a);
      setGoals(g);
    });
    return () => {
      live = false;
    };
  }, [fetchFn]);

  const choose = useCallback(
    async (row: WardrobeRow): Promise<void> => {
      if (busy || wardrobe === null || wardrobe === 'loading') return;
      const token = await TOKENS.get();
      if (token === null) return;
      setBusy(true);
      setFailed(false);
      const result = await equipItem(ENDPOINT, token, tab, row.id, fetchFn);
      setBusy(false);
      if (result.ok) setWardrobe({ ...wardrobe, appearance: result.appearance });
      else setFailed(true);
    },
    [busy, wardrobe, tab, fetchFn],
  );

  const replace = useCallback(
    async (slot: number): Promise<void> => {
      const token = await TOKENS.get();
      if (token === null || busy) return;
      setBusy(true);
      setFailed(false);
      const next = await replaceGoal(ENDPOINT, token, slot, fetchFn);
      setBusy(false);
      if (next === null) setFailed(true);
      else setGoals(next);
    },
    [busy, fetchFn],
  );

  const worn = wardrobe === null || wardrobe === 'loading' ? {} : wardrobe.appearance;
  const title = wornName(worn.title, locale);
  return (
    <main className="screen profile" data-testid="profile">
      <header className="settings-head">
        <Button variant="text" onClick={onBack}>
          {t('ui.room.back')}
        </Button>
        <h1>{t('ui.profile.title')}</h1>
      </header>
      <section aria-labelledby="appearance-h" className="appearance">
        <h2 id="appearance-h">{t('ui.appearance.title')}</h2>
        <div className="appearance-preview" data-testid="appearance-preview" aria-live="polite">
          <span className="frame-ring" data-frame={worn.frame ?? 'none'}>
            <Avatar player={1} initials="" />
          </span>
          <span className="meta">
            {[worn.frame, worn.pawnColor, worn.diceMaterial]
              .map((id) => wornName(id, locale))
              .filter((n): n is string => n !== null)
              .join(' · ')}
          </span>
          {title !== null && (
            <span className="appearance-title" data-testid="appearance-title">
              {title}
            </span>
          )}
        </div>
        {wardrobe === 'loading' && <p role="status" className="meta" />}
        {wardrobe === null && (
          <p role="alert" className="notice" data-testid="appearance-offline">
            {t('ui.hub.noConnection')}
          </p>
        )}
        {wardrobe !== null && wardrobe !== 'loading' && (
          <>
            <div
              className="rl-sheettabs"
              role="tablist"
              aria-label={t('ui.appearance.title')}
              onKeyDown={onTablistKey(APPEARANCE_TABS, tab, setTab)}
            >
              {APPEARANCE_TABS.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  tabIndex={tabIndexOf(id === tab)}
                  aria-selected={id === tab}
                  onClick={() => setTab(id)}
                >
                  {t(`ui.appearance.tab.${id}` as MessageKey)}
                </button>
              ))}
            </div>
            <ul role="tabpanel" className="wardrobe" data-testid="wardrobe">
              {wardrobeRows(tab, wardrobe, locale).map((row) => (
                <li key={row.id ?? 'standard'} className="rl-row" data-state={row.state.kind}>
                  <span className="grow">{row.name ?? t('ui.appearance.default')}</span>
                  {row.state.kind === 'chosen' && (
                    <button type="button" aria-disabled="true">
                      {t('ui.appearance.chosen')}
                    </button>
                  )}
                  {row.state.kind === 'choose' && (
                    <button type="button" aria-disabled={busy} onClick={() => void choose(row)}>
                      {t('ui.appearance.choose')}
                    </button>
                  )}
                  {row.state.kind === 'level' && (
                    <button
                      type="button"
                      aria-disabled="true"
                      aria-label={t('ui.appearance.levelA11y', { n: row.state.level })}
                    >
                      <span aria-hidden="true">🔒 </span>
                      {t('ui.appearance.level', { n: row.state.level })}
                    </button>
                  )}
                  {row.state.kind === 'achievement' && (
                    <button type="button" aria-disabled="true">
                      <span aria-hidden="true">🔒 </span>
                      {t('ui.appearance.achievement')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {failed && (
              <p role="alert" className="notice">
                {t('ui.hub.noConnection')}
              </p>
            )}
          </>
        )}
      </section>
      {goals !== null && (
        <Goals view={goals} busy={busy} onReplace={(slot) => void replace(slot)} />
      )}
      {achievements !== null && <Achievements list={achievements} />}
      <AccountSection />
    </main>
  );
}
