/**
 * Hub with the «Грати» sheet (#93, mockups M01, M02): the brand mark, then «Як граємо?» with «Проти ботів» first
 * (a solo room started at once, decision 2) and «З друзями» (create a room or enter a code). The last choice is
 * remembered and marked. The sheet is open on the hub, so both ways to play are one tap away; why the last room
 * ended shows on top.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  defaultLimitMin,
  LIMIT_STEP_MIN,
  MAX_LIMIT_MIN,
  MAX_ROOM_SEATS,
  MIN_LIMIT_MIN,
  MIN_ROOM_SEATS,
  ROOM_CODE_LENGTH,
  type EventProps,
} from '@rollisle/protocol';
import type { MessageKey } from '../i18n/i18n.ts';
import type { RoomEnd } from '../net/connection.ts';
import { normaliseCode } from '../net/connection.ts';
import { friendFromUrl, leagueFromUrl } from '../net/invite.ts';
import type { SkinTrial } from '../net/shop.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { loadBotLevel, type BotLevel } from '../net/botLevel.ts';
import { Badge, ContextButton } from '../ui/index.ts';
import { Settings } from './Settings.tsx';
import { HubRail, HubTabBar, SettingsButton, type HubTab } from './HubNav.tsx';
import { HubPanel } from '../layout/HubPanel.tsx';
import { useLayoutClass } from '../layout/useLayoutClass.ts';
import { Profile } from './Profile.tsx';
import { Friends } from './Friends.tsx';
import { InboxBanner } from './InboxBanner.tsx';
import { useWeekStart } from '../profile/useWeekStart.ts';
import { LeagueSummary } from './LeagueSummary.tsx';
import { deviceStorage } from '../app/storage.ts';
import { Fork, forkPending } from '../onboarding/Fork.tsx';
import { CheckoutReturn, checkoutFromUrl } from '../shop/CheckoutReturn.tsx';
import { GuestBanner } from '../account/GuestBanner.tsx';
import { DeletionBanner } from '../account/DeletionBanner.tsx';
import { ConsentCard } from '../analytics/ConsentCard.tsx';
import { analytics } from '../analytics/instance.ts';
import { Skins } from './Skins.tsx';
import {
  DEFAULT_BOTS,
  loadPlayChoice,
  MAX_BOTS,
  MIN_BOTS,
  savePlayChoice,
  type PlayChoice,
  type SoloOptions,
} from './playChoice.ts';

/** The game's name is the brand mark (no logo asset yet); it is not translated. */
const BRAND = 'Rollisle';

const trackFork = (e: EventProps<'onboarding_step'>): void =>
  analytics().track('onboarding_step', e);

const NOTICE: Record<RoomEnd, MessageKey> = {
  kicked: 'ui.room.kicked',
  expired: 'ui.room.closed',
  replaced: 'ui.room.closed',
  roomGone: 'ui.room.closed',
  codeInvalid: 'ui.room.codeInvalid',
  roomFull: 'ui.room.full',
  versionMismatch: 'ui.hub.noConnection',
  // #70: no own copy yet; the code stays in the field to retry later.
  rateLimited: 'ui.reject.serverError',
  inviteGone: 'ui.call.gone',
  payingReleased: 'ui.room.payingReleased',
  network: 'ui.hub.noConnection',
};

export interface HomeProps {
  readonly notice: RoomEnd | null;
  readonly busy: boolean;
  /** `limitMin` is null while the host keeps the room default (D122). */
  readonly onCreate: (seats: number, limitMin: number | null) => void;
  readonly onJoin: (code: string) => void;
  /** Issue 110 decision 7: «Запросити» in a friend row; the app opens a waiting room first. */
  readonly onInviteFriend?: (userId: string) => void;
  /** «Проти ботів»: a room of `seats` with this player alone, started at once with these options. */
  readonly onSolo?: (seats: number, options: SoloOptions) => void;
  /** #95: «Зіграти першу гру» of the solo fork. */
  readonly onFirstGame?: () => void;
  /** «Скіни» → «Спробувати з ботами» (D76): a solo match with bots on the trial skin. */
  readonly onTrySkin?: (trial: SkinTrial) => void;
}

export function Home({
  notice,
  busy,
  onCreate,
  onJoin,
  onSolo,
  onFirstGame,
  onInviteFriend,
  onTrySkin,
}: HomeProps) {
  const { t } = useI18n();
  const [last, setLast] = useState<PlayChoice | null>(() => loadPlayChoice(localStorage));
  const choose = (c: PlayChoice): void => {
    savePlayChoice(localStorage, c);
    setLast(c);
  };
  const [bots, setBots] = useState(DEFAULT_BOTS);
  const [noTimers, setNoTimers] = useState(false);
  const [calmPace, setCalmPace] = useState(false);
  const [seats, setSeats] = useState(4);
  const [limit, setLimit] = useState<number | null>(null);
  const shownLimit = limit ?? defaultLimitMin(seats);
  const stepLimit = (d: number): void =>
    setLimit(Math.min(MAX_LIMIT_MIN, Math.max(MIN_LIMIT_MIN, shownLimit + d)));
  const [code, setCode] = useState('');
  const valid = normaliseCode(code);
  const [settings, setSettings] = useState(false);
  const layout = useLayoutClass();
  const wide = layout === 'desktop' || layout === 'tablet';
  /** S1: a desktop navigates by the left rail, a phone and a tablet by the bottom bar. */
  const rail = layout === 'desktop';
  /** Issue 237: the provider sent the buyer back to `/shop/checkout/{id}`. */
  const [checkout, setCheckout] = useState(() => checkoutFromUrl(location.pathname));
  /** A `/f/{code}` link opens «Друзі» with that code once; the address goes back to `/`. */
  const [linked, setLinked] = useState(() => friendFromUrl(location.pathname));
  /** The hub destination on screen; `/f/{code}` opens «Друзі», `/league` opens «Ліга» once. */
  const [tab, setTab] = useState<HubTab>(() =>
    leagueFromUrl(location.pathname) ? 'league' : linked !== null ? 'friends' : 'play',
  );
  const toPlay = (): void => setTab('play');
  /** Bumped when the bar opens «Друзі» or «Ліга», so the screen starts on that tab. */
  const [friendsOpen, setFriendsOpen] = useState(0);
  useEffect(() => {
    if (friendFromUrl(location.pathname) !== null || leagueFromUrl(location.pathname))
      history.replaceState(null, '', '/');
  }, []);
  useWeekStart();
  const [fork, setFork] = useState(() => onFirstGame !== undefined && forkPending(deviceStorage()));
  /** #97 decision 5: the level the solo bots get, read again after Settings (the lock may have changed). */
  const [botLevel, setBotLevel] = useState<BotLevel | null>(null);
  const soloOffered = onSolo !== undefined;
  useEffect(() => {
    if (!soloOffered || settings) return;
    let live = true;
    void loadBotLevel(ENDPOINT, TOKENS).then((v) => {
      if (live) setBotLevel(v?.effective ?? null);
    });
    return () => {
      live = false;
    };
  }, [soloOffered, settings]);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (valid === null || busy) return;
    choose('friends');
    onJoin(valid);
  };

  if (checkout !== null)
    return (
      <CheckoutReturn
        checkoutId={checkout}
        onDone={(to) => {
          history.replaceState(null, '', '/');
          setCheckout(null);
          setTab(to === 'skins' ? 'skins' : 'play');
        }}
      />
    );
  // Issue 103 decision 6: from 768 px a hub screen is a panel over the hub; on a phone it is the whole screen.
  const closeFriends = (): void => {
    setTab('play');
    setLinked(null);
  };
  const select = (next: HubTab): void => {
    if (next !== 'friends') setLinked(null);
    // «Друзі» and «Ліга» are one screen with two tabs: a bar tap opens it again on that tab.
    if (next !== tab && (next === 'friends' || next === 'league')) setFriendsOpen((n) => n + 1);
    setTab(next);
  };
  // S1 mount points: each destination other than «Грати» renders its screen with `onBack` back to «Грати».
  const sub: { label: string; el: ReactNode } | null = settings
    ? { label: t('ui.settings.title'), el: <Settings onBack={() => setSettings(false)} /> }
    : tab === 'profile'
      ? { label: t('ui.profile.title'), el: <Profile onBack={toPlay} /> }
      : tab === 'skins'
        ? { label: t('ui.skins.title'), el: skinsScreen() }
        : tab === 'friends' || tab === 'league'
          ? { label: t('ui.friends.title'), el: friendsScreen() }
          : null;
  /** A destination open as a panel (from 768 px) stays marked; «Налаштування» is not a destination. */
  const current: HubTab = sub === null || settings ? 'play' : tab;
  /** A phone shows a hub screen as the whole page; the bar stays under a destination, not under «Налаштування». */
  const page = sub !== null && !wide;

  function skinsScreen(): ReactNode {
    return (
      <Skins
        onBack={toPlay}
        {...(onTrySkin === undefined
          ? {}
          : {
              onTry: (trial: SkinTrial) => {
                // Back on the hub, which shows the room's start or why it failed.
                setTab('play');
                onTrySkin(trial);
              },
            })}
      />
    );
  }

  function friendsScreen(): ReactNode {
    return (
      <Friends
        key={friendsOpen}
        onBack={closeFriends}
        code={linked}
        tab={tab === 'league' ? 'league' : 'friends'}
        // Its own tabs keep the bar's mark in step.
        onTab={setTab}
        {...(onInviteFriend === undefined
          ? {}
          : {
              onInvite: (userId: string) => {
                setTab('play');
                setLinked(null);
                choose('friends');
                onInviteFriend(userId);
              },
            })}
      />
    );
  }

  // One shell for every state, so the bar keeps its focus and the hub its scroll when a destination opens.
  const hidden = sub !== null && wide ? { inert: true, 'aria-hidden': true } : {};
  return (
    <>
      {sub !== null && wide && <HubPanel label={sub.label}>{sub.el}</HubPanel>}
      <div className={rail ? 'hub-shell hub-shell-rail' : 'hub-shell'} {...hidden}>
        {rail && (
          <HubRail current={current} onSelect={select} onSettings={() => setSettings(true)} />
        )}
        {page ? (
          sub.el
        ) : (
          <main className="screen home">
            <header className="hub-head">
              <p className="wordmark" aria-hidden="true">
                {BRAND}
              </p>
              {!rail && <SettingsButton onClick={() => setSettings(true)} />}
            </header>
            {notice !== null && (
              <p role="alert" className="notice" data-testid="notice">
                {t(NOTICE[notice])}
              </p>
            )}
            <InboxBanner
              onJoin={(c) => {
                if (busy) return;
                choose('friends');
                onJoin(c);
              }}
            />
            <DeletionBanner />
            <GuestBanner onOpen={() => setTab('profile')} />
            <h1>{t('ui.hub.howPlay')}</h1>
            <LeagueSummary />
            <ConsentCard hidden={fork && onFirstGame !== undefined} />

            {fork && onFirstGame !== undefined && (
              <Fork
                track={trackFork}
                onDone={(next) => {
                  setFork(false);
                  if (next === 'firstGame') onFirstGame();
                  else if (onSolo !== undefined) {
                    choose('bots');
                    onSolo(bots + 1, { noTimers, calmPace: calmPace && !noTimers });
                  }
                }}
              />
            )}

            {onSolo !== undefined && (
              <section
                aria-labelledby="bots-h"
                className="rl-card play-option"
                data-testid="play-bots"
              >
                <h2 id="bots-h">
                  {t('ui.hub.vsBots')} {last === 'bots' && <Badge>{t('ui.hub.lastChoice')}</Badge>}
                </h2>
                <p className="meta">{t('ui.hub.vsBotsDesc')}</p>
                {botLevel !== null && (
                  <p className="meta" data-testid="solo-bot-level">
                    {t(`ui.hub.botLevel.${botLevel}`)}
                  </p>
                )}
                <div className="stepper" role="group" aria-label={t('ui.hub.bots')}>
                  <span>{t('ui.hub.bots')}</span>
                  <button
                    type="button"
                    aria-label={`${t('ui.hub.bots')} −`}
                    aria-disabled={bots <= MIN_BOTS}
                    onClick={() => setBots((n) => Math.max(MIN_BOTS, n - 1))}
                  >
                    −
                  </button>
                  <output aria-live="polite" data-testid="bots">
                    {bots}
                  </output>
                  <button
                    type="button"
                    aria-label={`${t('ui.hub.bots')} +`}
                    aria-disabled={bots >= MAX_BOTS}
                    onClick={() => setBots((n) => Math.min(MAX_BOTS, n + 1))}
                  >
                    +
                  </button>
                </div>
                <label className="tempo">
                  <input
                    type="checkbox"
                    data-testid="solo-notimers"
                    checked={noTimers}
                    onChange={(e) => setNoTimers(e.target.checked)}
                  />
                  <span>{t('ui.tempo.notimers.desc')}</span>
                </label>
                <label className="tempo">
                  <input
                    type="checkbox"
                    data-testid="solo-calm"
                    checked={calmPace}
                    disabled={noTimers}
                    onChange={(e) => setCalmPace(e.target.checked)}
                  />
                  <span>{t('ui.tempo.calm.name')}</span>
                </label>
                <ContextButton
                  disabled={busy}
                  onClick={() => {
                    choose('bots');
                    onSolo(bots + 1, { noTimers, calmPace: calmPace && !noTimers });
                  }}
                >
                  {t('ui.hub.startBots')}
                </ContextButton>
              </section>
            )}

            <section aria-labelledby="friends-h" className="rl-card play-option">
              <h2 id="friends-h">
                {t('ui.hub.withFriends')}{' '}
                {last === 'friends' && <Badge>{t('ui.hub.lastChoice')}</Badge>}
              </h2>
              <p className="meta">{t('ui.hub.withFriendsDesc')}</p>
            </section>

            <section aria-labelledby="create-h">
              <h2 id="create-h">{t('ui.hub.createRoom')}</h2>
              <div className="stepper" role="group" aria-label={t('ui.room.seats')}>
                <span>{t('ui.room.seats')}</span>
                <button
                  type="button"
                  aria-label={`${t('ui.room.seats')} −`}
                  aria-disabled={seats <= MIN_ROOM_SEATS}
                  onClick={() => setSeats((n) => Math.max(MIN_ROOM_SEATS, n - 1))}
                >
                  −
                </button>
                <output aria-live="polite" data-testid="seats">
                  {seats}
                </output>
                <button
                  type="button"
                  aria-label={`${t('ui.room.seats')} +`}
                  aria-disabled={seats >= MAX_ROOM_SEATS}
                  onClick={() => setSeats((n) => Math.min(MAX_ROOM_SEATS, n + 1))}
                >
                  +
                </button>
              </div>
              {/* ux-spec-v2 §6.2: host setting «Ліміт партії» 15–90 min in steps of 5, buttons not a slider. */}
              <div className="stepper" role="group" aria-label={t('ui.room.limit')}>
                <span>{t('ui.room.limit')}</span>
                <button
                  type="button"
                  aria-label={`${t('ui.room.limit')} −`}
                  aria-disabled={shownLimit <= MIN_LIMIT_MIN}
                  onClick={() => stepLimit(-LIMIT_STEP_MIN)}
                >
                  −
                </button>
                <output aria-live="polite" data-testid="limit">
                  {t('ui.room.limitValue', { limit: shownLimit })}
                </output>
                <button
                  type="button"
                  aria-label={`${t('ui.room.limit')} +`}
                  aria-disabled={shownLimit >= MAX_LIMIT_MIN}
                  onClick={() => stepLimit(LIMIT_STEP_MIN)}
                >
                  +
                </button>
              </div>
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => {
                  choose('friends');
                  onCreate(seats, limit);
                }}
              >
                {notice === 'expired' ? t('ui.room.createNew') : t('ui.hub.createRoom')}
              </button>
            </section>

            <section aria-labelledby="join-h">
              <h2 id="join-h">{t('ui.hub.enterCode')}</h2>
              <form onSubmit={submit}>
                <input
                  aria-label={t('ui.room.code')}
                  value={code}
                  maxLength={ROOM_CODE_LENGTH + 2}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => setCode(e.target.value)}
                />
                <button type="submit" disabled={busy || valid === null}>
                  {t('ui.hub.enterCode')}
                </button>
              </form>
            </section>
            <p className="note">{t('ui.hub.quickLater')}</p>
          </main>
        )}
        {!rail && !(page && settings) && <HubTabBar current={current} onSelect={select} />}
      </div>
    </>
  );
}
