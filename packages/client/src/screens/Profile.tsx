/**
 * «Профіль» from the hub (issue 116 decision 4): «Вигляд» (D182, issue 112 decision 4) with the tabs Рамка / Титул /
 * Колір фішки / Кубики, a preview of the avatar with the frame ring and the title under it, and «Обрати»; then the
 * weekly goals (issue 114) and the achievements (issue 113). «Акаунт» (issue 109) closes the screen; level and history join with their APIs. «Назад» and Esc go to the hub.
 * UI redesign S9 (mockup «Профіль»): the order is now an espresso hero with the worn look, then goals and achievements
 * as panels, then «Вигляд» with the wardrobe as tiles; a tile's preview falls back to the base look for an unknown token.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ENDPOINT, TOKENS, hubToken } from '../app/endpoint.ts';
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
import { Avatar, Banner, Icon, Tabs, TopBar, tabId } from '../ui/index.ts';
import { diceLook, pawnToken } from '../board/looks.ts';
import { loadAchievements, type AchievementView } from '../net/achievements.ts';
import { Achievements } from '../profile/Achievements.tsx';
import { achievementsSeen, newAchievements } from '../profile/achievementNews.ts';
import { loadGoals, replaceGoal, type GoalsView } from '../net/goals.ts';
import { Goals } from '../profile/Goals.tsx';
import { loadHistory, type HistoryEntry } from '../net/history.ts';
import { History } from '../profile/History.tsx';
import { loadStats, type ProfileStats } from '../net/stats.ts';
import { Stats } from '../profile/Stats.tsx';
import { loadProgress, type ProgressView } from '../net/progress.ts';
import { AccountSection } from '../account/AccountSection.tsx';
import { AccountApi } from '../net/account.ts';
import { initialsOf } from './League.tsx';
import { NickEdit } from '../profile/NickEdit.tsx';
import '../profile/profile.css';

export interface ProfileProps {
  readonly onBack: () => void;
  /** Tests pass a fetch; the app uses the global one. */
  readonly fetchFn?: typeof fetch;
  /** Opened from the hub banner «Прив'язати вхід» (scenario audit g6 F1-H1): «Акаунт» comes into view. */
  readonly focusAccount?: boolean;
  /** З1042: the new achievements are on screen, so the badge on «Профіль» goes. */
  readonly onAchievementsSeen?: () => void;
}

export function Profile({
  onBack,
  fetchFn = fetch,
  focusAccount = false,
  onAchievementsSeen,
}: ProfileProps) {
  const { t, locale } = useI18n();
  const [wardrobe, setWardrobe] = useState<Wardrobe | null | 'loading'>('loading');
  const [tab, setTab] = useState<AppearanceTab>('frame');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [achievements, setAchievements] = useState<AchievementView[] | null>(null);
  /** З1042: opened since the last visit; stays marked until this screen closes. */
  const [fresh, setFresh] = useState<readonly string[]>([]);
  const seenTo = useRef(onAchievementsSeen);
  seenTo.current = onAchievementsSeen;
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [stats, setStats] = useState<ProfileStats | null>(null);
  const [goals, setGoals] = useState<GoalsView | null>(null);
  const [progress, setProgress] = useState<ProgressView | null>(null);
  /** The player's nick in the hero (round 2, u1 M3): from the session, null until it answers. */
  const [nick, setNick] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // Taken already: Esc closed a sheet over this screen (З750).
      if (e.key === 'Escape' && !e.defaultPrevented) onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  useEffect(() => {
    let live = true;
    void hubToken(fetchFn).then(async (token) => {
      if (token === null) {
        if (live) setWardrobe(null);
        return;
      }
      const [w, a, g, p, me, hist, st] = await Promise.all([
        loadWardrobe(ENDPOINT, token, fetchFn),
        loadAchievements(ENDPOINT, token, fetchFn),
        loadGoals(ENDPOINT, token, fetchFn),
        loadProgress(ENDPOINT, token, fetchFn),
        new AccountApi(ENDPOINT, TOKENS, fetchFn).session(),
        loadHistory(ENDPOINT, token, fetchFn),
        loadStats(ENDPOINT, token, fetchFn),
      ]);
      if (!live) return;
      // A refunded field stops being the field of the player's rooms (UX v2 «Повернення коштів»).
      if (w !== null) forgetUnowned(w.owned);
      setWardrobe(w);
      setAchievements(a);
      if (a !== null) {
        setFresh(newAchievements(a));
        achievementsSeen(a);
        seenTo.current?.();
      }
      setGoals(g);
      setProgress(p);
      setHistory(hist);
      setStats(st);
      setNick(me?.nick ?? null);
    });
    return () => {
      live = false;
    };
  }, [fetchFn]);

  // F4-M1: after a merge into an account this screen shows the account's nick, not the guest's.
  const rereadNick = useCallback((): void => {
    void new AccountApi(ENDPOINT, TOKENS, fetchFn).session().then((me) => {
      if (me?.nick != null) setNick(me.nick);
    });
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
  const achievementsPanel = achievements !== null && (
    <Achievements list={achievements} fresh={fresh} />
  );
  const panelId = 'appearance-panel';
  const tabPrefix = 'appearance';
  return (
    <main className="screen profile rl-page" data-testid="profile">
      <TopBar
        title={t('ui.profile.title')}
        onBack={onBack}
        backLabel={t('ui.room.back')}
        backIcon={<Icon name="back" />}
      />
      <div className="profile-hero">
        <div className="appearance-preview" data-testid="appearance-preview" aria-live="polite">
          <span className="profile-hero-av">
            <span className="frame-ring" data-frame={worn.frame ?? 'none'}>
              <Avatar player={1} initials={nick === null ? '' : initialsOf(nick)} />
            </span>
          </span>
          <span className="profile-hero-text">
            {nick !== null && <NickEdit nick={nick} fetchFn={fetchFn} onChanged={setNick} />}
            {title !== null && (
              <span className="appearance-title" data-testid="appearance-title">
                {title}
              </span>
            )}
            <span className="meta">
              {[worn.frame, worn.pawnColor, worn.diceMaterial]
                .map((id) => wornName(id, locale))
                .filter((n): n is string => n !== null)
                .join(' · ')}
            </span>
            {progress !== null && <Level view={progress} />}
          </span>
        </div>
      </div>
      {/* New ones come first, so whoever follows the badge sees them without a scroll. */}
      {fresh.length > 0 && achievementsPanel}
      {goals !== null && (
        <Goals view={goals} busy={busy} onReplace={(slot) => void replace(slot)} />
      )}
      {stats !== null && <Stats stats={stats} />}
      {history !== null && <History list={history} />}
      {fresh.length === 0 && achievementsPanel}
      <section aria-labelledby="appearance-h" className="appearance profile-panel">
        <h2 id="appearance-h" className="profile-sec">
          {t('ui.appearance.title')}
        </h2>
        {wardrobe === 'loading' && <p role="status" className="meta" />}
        {wardrobe === null && (
          <Banner tone="hint" role="alert" testId="appearance-offline">
            {t('ui.hub.noConnection')}
          </Banner>
        )}
        {wardrobe !== null && wardrobe !== 'loading' && (
          <>
            <Tabs
              label={t('ui.appearance.title')}
              items={APPEARANCE_TABS.map((id) => ({
                id,
                label: t(`ui.appearance.tab.${id}` as MessageKey),
              }))}
              value={tab}
              onChange={setTab}
              controls={panelId}
              idPrefix={tabPrefix}
            />
            {/* Scenario audit r6 group 7 L7 (spec §25 З477): the tab panel wraps the list, so its tiles stay list items
                for the screen reader (a `ul` with role tabpanel left 13 orphan `li`). */}
            <div id={panelId} role="tabpanel" aria-labelledby={tabId(tabPrefix, tab)}>
              <ul className="wardrobe" data-testid="wardrobe">
                {wardrobeRows(tab, wardrobe, locale).map((row) => (
                  <li
                    key={row.id ?? 'standard'}
                    className="wardrobe-tile"
                    data-state={row.state.kind}
                  >
                    <span className="wardrobe-name">{row.name ?? t('ui.appearance.default')}</span>
                    <WardrobeLook tab={tab} id={row.id} />
                    {row.state.kind === 'chosen' && (
                      <button type="button" className="wardrobe-state on" aria-disabled="true">
                        {t('ui.appearance.chosen')}
                      </button>
                    )}
                    {row.state.kind === 'choose' && (
                      <button
                        type="button"
                        className="wardrobe-state"
                        aria-disabled={busy}
                        onClick={() => void choose(row)}
                      >
                        {t('ui.appearance.choose')}
                      </button>
                    )}
                    {row.state.kind === 'level' && (
                      <button
                        type="button"
                        className="wardrobe-state locked"
                        aria-disabled="true"
                        aria-label={t('ui.appearance.levelA11y', { n: row.state.level })}
                      >
                        <Icon name="lock" size={14} />
                        {t('ui.appearance.level', { n: row.state.level })}
                      </button>
                    )}
                    {row.state.kind === 'achievement' && (
                      <button type="button" className="wardrobe-state locked" aria-disabled="true">
                        <Icon name="lock" size={14} />
                        {t('ui.appearance.achievement')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            {failed && (
              <Banner tone="hint" role="alert">
                {t('ui.hub.noConnection')}
              </Banner>
            )}
          </>
        )}
      </section>
      {/* F1-H1: scroll once the cards above have loaded, or they push «Акаунт» back off screen. */}
      <AccountSection focus={focusAccount && wardrobe !== 'loading'} onAccountChange={rereadNick} />
    </main>
  );
}

/** Level pill, XP bar and «240 / 600 XP до рівня 4» in the hero; level 30 has no next level, so only the pill. */
function Level({ view }: { readonly view: ProgressView }) {
  const { t } = useI18n();
  const next = view.next;
  return (
    <span className="profile-level" data-testid="profile-level">
      <span className="profile-level-row">
        <span className="profile-level-pill">{t('ui.profile.level', { n: view.level })}</span>
        {next !== null && (
          <span className="profile-xp" aria-hidden="true">
            <b style={{ width: `${Math.min(100, (100 * view.xp) / next)}%` }} />
          </span>
        )}
      </span>
      {next !== null && (
        <span className="profile-xp-text num">
          {t('ui.profile.xp', { xp: view.xp, next, level: view.level + 1 })}
        </span>
      )}
    </span>
  );
}

/** Decorative look of a wardrobe tile: the frame around an avatar, the pawn colour, the die material. */
function WardrobeLook({ tab, id }: { readonly tab: AppearanceTab; readonly id: string | null }) {
  if (tab === 'frame')
    return (
      <span className="wardrobe-look" aria-hidden="true">
        <span className="frame-ring" data-frame={id ?? 'none'}>
          <Avatar player={1} initials="" />
        </span>
      </span>
    );
  if (tab === 'pawnColor') {
    const token = pawnToken(id ?? undefined);
    return (
      <span className="wardrobe-look" aria-hidden="true">
        <span
          className="wardrobe-pawn"
          style={{ background: `var(--${token ?? 'player-1'}, var(--player-1))` }}
        />
      </span>
    );
  }
  if (tab === 'diceMaterial') {
    const look = diceLook(id ?? undefined);
    return (
      <span className="wardrobe-look" aria-hidden="true">
        <span
          className="wardrobe-die"
          style={{
            background: `var(--${look.face}, var(--cream-hi))`,
            color: `var(--${look.pip}, var(--graphite))`,
          }}
        >
          <i />
          <i />
        </span>
      </span>
    );
  }
  return (
    <span className="wardrobe-look" aria-hidden="true">
      <Icon name="crown" size={28} />
    </span>
  );
}
