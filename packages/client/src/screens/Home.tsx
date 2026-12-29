/**
 * Hub with the «Грати» sheet (#93, mockups M01, M02): the brand mark, then «Як граємо?» with «Проти ботів» first
 * (a solo room started at once, decision 2) and «З друзями» (create a room or enter a code). The last choice is
 * remembered and marked. The sheet is open on the hub, so both ways to play are one tap away; why the last room
 * ended shows on top.
 */
import { OPERATOR_EMAIL } from '../legal/links.ts';
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  LIMIT_STEP_MIN,
  MAX_LIMIT_MIN,
  MAX_ROOM_SEATS,
  MIN_LIMIT_MIN,
  MIN_ROOM_SEATS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  type EventProps,
  type ChallengeId,
} from '@rollisle/protocol';
import type { MessageKey } from '../i18n/i18n.ts';
import type { RoomEnd } from '../net/connection.ts';
import { codeChars, normaliseCode } from '../net/connection.ts';
import { friendFromUrl, leagueFromUrl } from '../net/invite.ts';
import type { Company } from '../net/friends.ts';
import type { SkinTrial } from '../net/shop.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { setScreen } from '../analytics/taps.ts';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { soloLimitMin, useNewcomer } from './soloLimit.ts';
import { realMin } from './roomSettings.ts';
import { lastBotLevel, loadBotLevel, type BotLevel } from '../net/botLevel.ts';
import { Badge, Banner, Button, ContextButton, Icon } from '../ui/index.ts';
import { Stepper, Switch } from '../ui/forms/index.ts';
import { closeOnBack } from '../ui/overlay/backCloses.ts';
import { SheetOverlay } from '../ui/overlay/index.ts';
import { Settings } from './Settings.tsx';
import { HubRail, HubTabBar, SettingsButton, type HubTab } from './HubNav.tsx';
import { HubPanel } from '../layout/HubPanel.tsx';
import { useLayoutClass } from '../layout/useLayoutClass.ts';
import { Profile } from './Profile.tsx';
import { Friends } from './Friends.tsx';
import { ReturnBanner } from './ReturnBanner.tsx';
import { HubNews } from './HubNews.tsx';
import { InboxBanner } from './InboxBanner.tsx';
import { CompanyTile } from './CompanyTile.tsx';
import { useWeekStart } from '../profile/useWeekStart.ts';
import { LeagueSummary } from './LeagueSummary.tsx';
import { AwayResult } from './AwayResult.tsx';
import { HubProgress } from './HubProgress.tsx';
import { deviceStorage, keepInTabOverReload, tabStorage } from '../app/storage.ts';
import { Fork, forkPending, forkSeen } from '../onboarding/Fork.tsx';
import { importOrReloadOnce, reloadPage } from '../app/retryImport.ts';
import { checkoutFromUrl } from '../shop/checkoutUrl.ts';
import { GuestBanner } from '../account/GuestBanner.tsx';
import { DeletionBanner } from '../account/DeletionBanner.tsx';
import { ModerationNotice } from '../account/ModerationNotice.tsx';
import { CardSeen } from '../analytics/CardSeen.tsx';
import { LegalUpdated } from '../legal/LegalUpdated.tsx';
import { ConsentCard } from '../analytics/ConsentCard.tsx';
import { analytics } from '../analytics/instance.ts';
import { FieldPicker } from '../skin/FieldPicker.tsx';
import { pickField, useRandomField, useRoomSkinPref } from '../skin/roomSkin.ts';
import { InstallCard } from '../push/InstallCard.tsx';
import { DeviceCard, DeviceNote } from '../device/DeviceCard.tsx';
import { savedDeviceMatch } from '../device/deviceMatch.ts';
import type { DeviceSetup } from '../device/deviceLink.ts';
import { TogetherCard, TogetherSheet } from '../device/TogetherCard.tsx';
import { useOnline } from '../net/online.ts';
import { ChallengeCard, ChallengeSheet } from '../challenges/ChallengeCard.tsx';
import { NewsCard } from '../news/NewsCard.tsx';
import { HubStage, useHubStill } from './HubStage.tsx';
import { usePageEdge } from '../app/pageEdge.ts';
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

/** The line of each way a room ends or refuses; the waiting room shows it too for a friend's link that failed (З481). */
export const NOTICE: Record<RoomEnd, MessageKey> = {
  kicked: 'ui.room.kicked',
  expired: 'ui.room.closed',
  // Network audit r1 L1: the seat went to another tab or device of the same player; the match goes on.
  replaced: 'ui.room.replaced',
  roomGone: 'ui.room.gone',
  codeInvalid: 'ui.room.noSuchCode',
  roomFull: 'ui.room.full',
  // Scenario audit r3 g1 M-3: «Кімната повна» stays as it was; the way in comes on its own line (noticeHint).
  roomFullAsk: 'ui.room.full',
  matchStarted: 'ui.room.started',
  matchStartedRematch: 'ui.room.startedRematch',
  matchLeft: 'ui.room.startedLeft',
  // Network audit r3 H1: a server of another protocol version and no client copy for it to follow.
  versionMismatch: 'ui.hub.updated',
  // #70: the code stays in the field to retry later.
  rateLimited: 'ui.room.tooManyAttempts',
  guestLimited: 'ui.room.tooManyGuests',
  inviteGone: 'ui.call.gone',
  linkAfterMatch: 'ui.room.linkAfterMatch',
  linkSameMatch: 'ui.room.linkSameMatch',
  payingReleased: 'ui.room.payingReleased',
  // Network audit r1 L2: a restart closed the waiting room.
  serverRestarted: 'ui.room.serverRestarted',
  suspended: 'ui.account.suspended',
  // Network audit r2 L4: the server, not the player's network.
  serverBusy: 'ui.hub.serverBusy',
  serverFull: 'ui.hub.serverFull',
  network: 'ui.hub.noConnection',
};

/** The shop's screens are not in the first load (scripts/budget.ts): most visits never open them. */
const importSkins = () => import('./Skins.tsx');
const Skins = lazy(async () => ({
  default: (await importOrReloadOnce(importSkins, tabStorage(), keepInTabOverReload, reloadPage))
    .Skins,
}));
const importCheckout = () => import('../shop/CheckoutReturn.tsx');
const CheckoutReturn = lazy(async () => ({
  default: (await importOrReloadOnce(importCheckout, tabStorage(), keepInTabOverReload, reloadPage))
    .CheckoutReturn,
}));

export interface HomeProps {
  readonly notice: RoomEnd | null;
  readonly busy: boolean;
  /** Backlog D09 (З454): the match's server stopped answering; the return card keeps asking for a while. */
  readonly matchLost?: boolean;
  /** `limitMin` is null while the host keeps the room default (D122). */
  readonly onCreate: (seats: number, limitMin: number | null) => void;
  readonly onJoin: (code: string) => void;
  /** Issue 110 decision 7: «Запросити» in a friend row; the app opens a waiting room first. */
  readonly onInviteFriend?: (userId: string, nick?: string) => void;
  /** Spec §25 З730: «Зіграти ще раз разом»: a waiting room of `seats`, then an invite to each of the friends. */
  readonly onGather?: (seats: number, friends: Company['friends']) => void;
  /** «Проти ботів»: a room of `seats` with this player alone, started at once with these options. */
  readonly onSolo?: (seats: number, options: SoloOptions) => void;
  /** «Випробування» (spec §25 З950). */
  readonly onChallenge?: (id: ChallengeId) => void;
  /** Open the list of challenges at once: the player comes back from one. */
  readonly atChallenges?: boolean;
  /** Spec §25 З980: a match with bots on this device, without the server; `'saved'` goes on with the unfinished one. */
  readonly onDevice?: (what: DeviceSetup | 'saved') => void;
  /** #95: «Зіграти першу гру» of the solo fork. */
  readonly onFirstGame?: () => void;
  /** «Скіни» → «Спробувати з ботами» (D76): a solo match with bots on the trial skin. */
  readonly onTrySkin?: (trial: SkinTrial) => void;
  /** Network audit r1 H3: «Повернутися в партію» to the match this session still holds a seat in. */
  readonly onReturn?: (matchId: string) => void;
  /** Network audit r2 N4: the server answers again; the app drops a «Немає зв'язку» notice. */
  readonly onReachable?: () => void;
}

export function Home({
  notice,
  busy,
  matchLost = false,
  onCreate,
  onJoin,
  onSolo,
  onChallenge,
  atChallenges = false,
  onDevice,
  onFirstGame,
  onInviteFriend,
  onGather,
  onTrySkin,
  onReturn,
  onReachable,
}: HomeProps) {
  const { t } = useI18n();
  const online = useOnline();
  /** #97 decision 5: the level the solo bots get, read again after Settings (the lock may have changed). */
  const [botLevel, setBotLevel] = useState<BotLevel | null>(null);
  /** Some browsers say «offline» with a working network (a VPN): a server that has just answered counts for more. */
  const noNetwork = !online && botLevel === null;
  /** З980: no way to the server now, so a match with bots is offered on the device (D1244). */
  const cut =
    onDevice !== undefined &&
    (noNetwork || notice === 'network' || notice === 'serverBusy' || notice === 'serverFull');
  /** The server cannot be asked at all: the room's own button and settings step aside. */
  const deviceOnly = cut && noNetwork;
  const [deviceSaved] = useState(() => savedDeviceMatch() !== null);
  /** With a network but no room on the server the player picks where a challenge runs. */
  const [challengeHere, setChallengeHere] = useState(true);
  const [last, setLast] = useState<PlayChoice | null>(() => loadPlayChoice(deviceStorage()));
  const choose = (c: PlayChoice): void => {
    savePlayChoice(deviceStorage(), c);
    setLast(c);
  };
  const [bots, setBots] = useState(DEFAULT_BOTS);
  const [noTimers, setNoTimers] = useState(false);
  const [calmPace, setCalmPace] = useState(false);
  const [seats, setSeats] = useState(4);
  const [limit, setLimit] = useState<number | null>(null);
  /** Retention audit r2 M6 (З264): the solo clock after the first match; null = the room default. */
  const [soloLimitChoice, setSoloLimitChoice] = useState<number | null>(null);
  const [code, setCode] = useState('');
  const codeInput = useRef<HTMLInputElement>(null);
  const friendsMode = useRef<HTMLElement>(null);
  /** The «Грати» sheet of a phone (UI redesign S1). */
  const [playSheet, setPlaySheet] = useState(false);
  const [challenges, setChallenges] = useState(atChallenges);
  /** Spec §25 З1000: who plays round this device. */
  const [together, setTogether] = useState(false);
  const valid = normaliseCode(code);
  /** Scenario audit r2 group 1 M-1: characters no room code has (0, O, 1, I…) say so, not a stale refusal. */
  const badChars = [
    ...new Set([...codeChars(code)].filter((c) => !ROOM_CODE_ALPHABET.includes(c))),
  ];
  /** The last join came from the code field: its refusal shows under the field, not at the top of the hub. */
  const [fieldJoin, setFieldJoin] = useState(false);
  /** Scenario audit r2 group 3 M-2: «Твоя партія ще триває» shows, so «Партія вже йде. Попроси друга…» is not said. */
  const [returnShown, setReturnShown] = useState(false);
  /** Scenario audit r5 g3 H-1 (З386): «Повернутися в партію» found the match over; the away result asks again. */
  const [returnFailed, setReturnFailed] = useState(0);
  /** The code the last field join sent: its refusal stays under the field only while the field still holds it. */
  const [sentCode, setSentCode] = useState<string | null>(null);
  const fieldNotice = fieldJoin && (sentCode === null || valid === sentCode) ? notice : null;
  const fieldError = useRef<HTMLDivElement>(null);
  // A small phone's sheet scrolls: the reason must land in view, with the field just above it.
  // Scenario audit r3 g1 M-1: the line about a character no code has, too (desktop's panel scrolls as well).
  const badCharLine = badChars.join(' ');
  useEffect(() => {
    if (fieldNotice !== null || badCharLine !== '')
      fieldError.current?.scrollIntoView?.({ block: 'nearest' });
  }, [fieldNotice, badCharLine]);
  const [settings, setSettings] = useState(false);
  const layout = useLayoutClass();
  const still = useHubStill();
  const field = useRoomSkinPref();
  const randomField = useRandomField();
  const wide = layout === 'desktop' || layout === 'tablet';
  // From 768 px there is no sheet: a rotation or a resize past it must not reopen one later by itself.
  useEffect(() => {
    if (wide) setPlaySheet(false);
  }, [wide]);
  /** S1: a desktop navigates by the left rail, a phone and a tablet by the bottom bar. */
  const rail = layout === 'desktop';
  /** Friend requests waiting, from the inbox poll and «Друзі» (scenario audit g6 G2-H2). */
  const [requests, setRequests] = useState(0);
  /** З1042: achievements opened since the last visit to «Профіль». */
  const [freshAch, setFreshAch] = useState(0);
  /** A friend's room invite is on screen: joining it comes before gathering people anew (З730). */
  const [invited, setInvited] = useState(false);
  /** Issue 237: the provider sent the buyer back to `/shop/checkout/{id}`. */
  const [checkout, setCheckout] = useState(() => checkoutFromUrl(location.pathname));
  /** A `/f/{code}` link opens «Друзі» with that code once; the address goes back to `/`. */
  const [linked, setLinked] = useState(() => friendFromUrl(location.pathname));
  /** The hub destination on screen; `/f/{code}` opens «Друзі», `/league` opens «Ліга» once. */
  /** g6 F1-H1: «Профіль» opened from the guest banner lands on «Акаунт». */
  const [profileFocus, setProfileFocus] = useState(false);
  const [tab, setTab] = useState<HubTab>(() =>
    leagueFromUrl(location.pathname) ? 'league' : linked !== null ? 'friends' : 'play',
  );
  const toPlay = (): void => {
    setProfileFocus(false);
    setTab('play');
  };
  /** Bumped when the bar opens «Друзі» or «Ліга», so the screen starts on that tab. */
  const [friendsOpen, setFriendsOpen] = useState(0);
  useEffect(() => {
    if (friendFromUrl(location.pathname) !== null || leagueFromUrl(location.pathname))
      history.replaceState(null, '', '/');
  }, []);
  useWeekStart();
  const [fork, setFork] = useState(() => onFirstGame !== undefined && forkPending(deviceStorage()));
  /**
   * Round-3 audit u4 M6: a match started from the hub answers the fork too. Before, «3 відмінності» stayed pending when
   * the player went through «Грати» instead of the card's own button, and came back after the match.
   */
  const closeFork = (): void => {
    if (!fork) return;
    forkSeen(deviceStorage());
    setFork(false);
  };
  /**
   * Scenario audit r4 group 5 L-5: a join by code may be refused (a wrong code, «Кімната повна»), so the fork stays
   * on the hub until the room opens, which takes the hub away.
   */
  const forkOnJoin = useRef(false);
  useEffect(
    () => () => {
      if (forkOnJoin.current) forkSeen(deviceStorage());
    },
    [],
  );
  // Round-3 audit u4 M7: «Грати» names the limit the solo room will really get (20 min for a newcomer, D143).
  const newcomer = useNewcomer();
  // Retention audit r2 M6 (З264): after the first match the solo clock is the player's to pick, like a friends room;
  // a newcomer's room keeps its own 20 min with «Навчальний темп» (D143).
  const soloPick = newcomer === false;
  const soloLimit =
    soloPick && !noTimers && soloLimitChoice !== null
      ? soloLimitChoice
      : soloLimitMin(bots + 1, newcomer);
  // Menus clarity audit r1 H1: the sheet promises what the room will say. A newcomer's room turns «Навчальний темп»
  // on by itself (D143), so its clock is 20 min, not the host default of 40; the length line is the room's headline.
  const learning = newcomer === true;
  const shownLimit = limit ?? soloLimitMin(seats, newcomer);
  const soloReal = realMin({ limitMin: soloLimit, learningPace: learning, calmPace });
  const friendsReal = realMin({ limitMin: shownLimit, learningPace: learning, calmPace: false });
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
  }, [soloOffered, settings, online]);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (valid === null || busy) return;
    if (fork) forkOnJoin.current = true;
    choose('friends');
    // Scenario audit r1 H-5, M-5: the sheet stays open, so a refusal shows under the field and one letter is fixed
    // in place; a join that works leaves the hub.
    setFieldJoin(true);
    setSentCode(valid);
    onJoin(valid);
  };

  // Plan «Аналітика гравців»: the screen on view for taps; every tab other than «Грати» opens its own screen.
  const screen = settings ? 'settings' : tab;
  useEffect(() => setScreen(screen), [screen]);

  // Issue 103 decision 6: from 768 px a hub screen is a panel over the hub; on a phone it is the whole screen.
  const closeFriends = (): void => {
    setProfileFocus(false);
    setTab('play');
    setLinked(null);
  };
  const select = (next: HubTab): void => {
    // From «Налаштування» (a panel beside the live rail) straight to another destination.
    setSettings(false);
    // A bar tap opens Profile as it is, not on «Акаунт» again (only the banner and the league call do).
    setProfileFocus(false);
    if (next !== 'friends') setLinked(null);
    // «Друзі» and «Ліга» are one screen with two tabs: a bar tap opens it again on that tab.
    if (next !== tab && (next === 'friends' || next === 'league')) setFriendsOpen((n) => n + 1);
    setTab(next);
  };
  // Menus clarity audit r1 M11: the system «back» (browser button, phone gesture) closed the whole game from a hub
  // screen. A screen other than «Грати» adds one history entry (at most one: a screen closed on screen leaves it for
  // the next one), and «back» returns to «Грати». No programmatic `history.back()`: it is async and would race the
  // next screen (and StrictMode's double effects).
  // З940: the «Грати» sheet and the challenge list count as such a screen.
  const away = settings || tab !== 'play' || playSheet || challenges || together;
  useEffect(() => {
    if (!away) return;
    if ((history.state as { rlHubScreen?: boolean } | null)?.rlHubScreen !== true)
      history.pushState({ rlHubScreen: true }, '');
  }, [away]);
  useEffect(() => {
    const onPop = (): void => {
      if (closeOnBack()) return;
      setSettings(false);
      setLinked(null);
      setPlaySheet(false);
      setChallenges(false);
      setTogether(false);
      setTab('play');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  // A phone's destinations lie on the page's own background; the hub, also under a panel, shows its water.
  usePageEdge(checkout === null && (wide || (tab === 'play' && !settings)) ? still.water : null);
  if (checkout !== null) {
    // Round-4 audit u4 M5: the purchase page is a hub page, with the bar (the rail on a desktop) marked at «Скіни».
    const leave = (next: HubTab): void => {
      history.replaceState(null, '', '/');
      setCheckout(null);
      select(next);
    };
    return (
      <div className={rail ? 'hub-shell hub-shell-rail' : 'hub-shell'}>
        {rail && (
          <HubRail
            current="skins"
            onSelect={leave}
            requests={requests}
            achievements={freshAch}
            onSettings={() => {
              leave('play');
              setSettings(true);
            }}
          />
        )}
        <Suspense fallback={null}>
          <CheckoutReturn
            checkoutId={checkout}
            onDone={(to) => leave(to === 'skins' ? 'skins' : 'play')}
          />
        </Suspense>
        {!rail && (
          <HubTabBar current="skins" onSelect={leave} requests={requests} achievements={freshAch} />
        )}
      </div>
    );
  }
  // S1 mount points: each destination other than «Грати» renders its screen with `onBack` back to «Грати».
  const sub: { label: string; el: ReactNode } | null = settings
    ? { label: t('ui.settings.title'), el: <Settings onBack={() => setSettings(false)} /> }
    : tab === 'profile'
      ? {
          label: t('ui.profile.title'),
          el: (
            <Profile
              onBack={toPlay}
              focusAccount={profileFocus}
              onAchievementsSeen={() => setFreshAch(0)}
            />
          ),
        }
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
                closeFork();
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
        onLink={() => {
          setProfileFocus(true);
          setTab('profile');
        }}
        onRequests={setRequests}
        {...(onInviteFriend === undefined
          ? {}
          : {
              onInvite: (userId: string, nick: string) => {
                setTab('play');
                setLinked(null);
                choose('friends');
                closeFork();
                setFieldJoin(false);
                onInviteFriend(userId, nick);
              },
            })}
      />
    );
  }

  const startBots = (onThisDevice: boolean): void => {
    if (onSolo === undefined) return;
    closeFork();
    choose('bots');
    // Back on the hub, so a failed start shows its notice there instead of behind the sheet.
    setPlaySheet(false);
    setFieldJoin(false);
    if (onThisDevice) {
      onDevice?.({ kind: 'solo', seats: bots + 1, limitMin: soloLimit, level: lastBotLevel() });
      return;
    }
    onSolo(bots + 1, {
      noTimers,
      calmPace: calmPace && !noTimers,
      ...(soloPick && !noTimers && soloLimitChoice !== null ? { limitMin: soloLimitChoice } : {}),
    });
  };
  // The ways to play (UX v2 §3 «Шторка Грати»): «Проти ботів» first, then «З друзями» with the room and the code.
  // A phone opens them in the «Грати» sheet; from 768 px they are the panel on the right of the hub.
  const modes = (
    <>
      {/* Spec §25 З740: one field for both ways to play, with its picture. */}
      <FieldPicker
        testId="hub-field"
        skin={field}
        random={randomField}
        onPick={(choice) => pickField(choice)}
      />
      {onSolo !== undefined && (
        <section aria-labelledby="bots-h" className="rl-card play-option" data-testid="play-bots">
          <h2 id="bots-h">
            {t('ui.hub.vsBots')} {last === 'bots' && <Badge>{t('ui.hub.lastChoice')}</Badge>}
          </h2>
          <p className="meta">{t('ui.hub.vsBotsDesc')}</p>
          <p className="meta" data-testid="solo-limit">
            {noTimers || deviceOnly
              ? t('ui.tempo.notimers.desc')
              : t('ui.tempo.normal.desc', { 'room.realMin': soloReal })}
          </p>
          {(botLevel !== null || deviceOnly) && (
            <p className="meta" data-testid="solo-bot-level">
              {t(`ui.hub.botLevel.${botLevel ?? lastBotLevel()}`)}
            </p>
          )}
          <Stepper
            label={t('ui.hub.bots')}
            downLabel={`${t('ui.hub.bots')} −`}
            upLabel={`${t('ui.hub.bots')} +`}
            value={bots}
            min={MIN_BOTS}
            max={MAX_BOTS}
            onChange={setBots}
            valueTestId="bots"
          />
          {soloPick && !noTimers && (
            <Stepper
              label={t('ui.room.limit')}
              downLabel={`${t('ui.room.limit')} −`}
              upLabel={`${t('ui.room.limit')} +`}
              value={soloLimit}
              min={MIN_LIMIT_MIN}
              max={MAX_LIMIT_MIN}
              step={LIMIT_STEP_MIN}
              onChange={setSoloLimitChoice}
              format={(v) => t('ui.room.limitValue', { limit: v })}
              valueTestId="solo-limit-value"
            />
          )}
          {!deviceOnly && (
            <>
              <Switch
                testId="solo-notimers"
                checked={noTimers}
                onChange={setNoTimers}
                label={t('ui.tempo.notimers.desc')}
                hint={t('ui.tempo.notimers.hint')}
              />
              <Switch
                testId="solo-calm"
                checked={calmPace}
                disabled={noTimers}
                onChange={setCalmPace}
                label={t('ui.tempo.calm.name')}
                hint={t('ui.tempo.calm.desc')}
              />
              <ContextButton disabled={busy} onClick={() => startBots(false)}>
                {t('ui.hub.startBots')}
              </ContextButton>
            </>
          )}
          {cut && (
            <>
              <DeviceNote />
              <Button
                variant={deviceOnly ? 'primary' : 'secondary'}
                data-testid="device-start"
                disabled={busy}
                onClick={() => startBots(true)}
              >
                {t('ui.device.start')}
              </Button>
            </>
          )}
        </section>
      )}

      <section
        ref={friendsMode}
        aria-labelledby="friends-h"
        className="rl-card play-option"
        data-testid="play-friends"
      >
        <h2 id="friends-h" tabIndex={-1}>
          {t('ui.hub.withFriends')} {last === 'friends' && <Badge>{t('ui.hub.lastChoice')}</Badge>}
        </h2>
        <p className="meta">{t('ui.hub.withFriendsDesc')}</p>
        <Stepper
          label={t('ui.room.seats')}
          downLabel={`${t('ui.room.seats')} −`}
          upLabel={`${t('ui.room.seats')} +`}
          value={seats}
          min={MIN_ROOM_SEATS}
          max={MAX_ROOM_SEATS}
          onChange={setSeats}
          valueTestId="seats"
        />
        {/* ux-spec-v2 §6.2: host setting «Ліміт партії» 15–90 min in steps of 5, buttons not a slider. */}
        <Stepper
          label={t('ui.room.limit')}
          downLabel={`${t('ui.room.limit')} −`}
          upLabel={`${t('ui.room.limit')} +`}
          value={shownLimit}
          min={MIN_LIMIT_MIN}
          max={MAX_LIMIT_MIN}
          step={LIMIT_STEP_MIN}
          onChange={setLimit}
          format={(v) => t('ui.room.limitValue', { limit: v })}
          valueTestId="limit"
        />
        <p className="meta" data-testid="friends-length">
          {t('ui.tempo.normal.desc', { 'room.realMin': friendsReal })}
        </p>
        {/* Menus clarity r1 re-check: the clock (20 min) beside the length (about 50) read as a contradiction. */}
        <p className="meta">{t('ui.tempo.realNote')}</p>
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => {
            closeFork();
            choose('friends');
            setFieldJoin(false);
            setPlaySheet(false);
            onCreate(seats, limit);
          }}
        >
          {notice === 'expired' ? t('ui.room.createNew') : t('ui.hub.createRoom')}
        </Button>
        <h3 id="join-h">{t('ui.hub.enterCode')}</h3>
        <form onSubmit={submit} aria-labelledby="join-h" className="hub-code">
          <input
            ref={codeInput}
            aria-label={t('ui.room.code')}
            value={code}
            maxLength={ROOM_CODE_LENGTH + 2}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setCode(e.target.value)}
          />
          {/* Menus clarity audit r1 M2: the button says what it does, not the heading again. */}
          <button type="submit" disabled={busy || valid === null}>
            {t('ui.hub.join')}
          </button>
        </form>
        <div ref={fieldError} className="hub-code-lines">
          {badChars.length > 0 ? (
            <p className="hub-code-error" role="alert" data-testid="code-bad-char">
              {t('ui.room.codeBadChar', { chars: badCharLine })}
            </p>
          ) : (
            fieldNotice !== null && (
              <>
                <p className="hub-code-error" role="alert" data-testid="notice">
                  {t(NOTICE[fieldNotice], { email: OPERATOR_EMAIL })}
                </p>
                {/* З1041: a friend code looks the same; nobody but the player knows which one this is. */}
                {fieldNotice === 'codeInvalid' && (
                  <p className="hub-code-error" role="status" data-testid="notice-friend-code">
                    {t('ui.room.maybeFriendCode')}
                  </p>
                )}
                {fieldNotice === 'roomFullAsk' && (
                  <p className="hub-code-error" data-testid="notice-hint">
                    {t('ui.room.fullAsk')}
                  </p>
                )}
              </>
            )
          )}
        </div>
      </section>
      {onDevice !== undefined && (
        <TogetherCard
          onOpen={() => {
            setPlaySheet(false);
            setTogether(true);
          }}
        />
      )}
      {onChallenge !== undefined && (
        <ChallengeCard
          onOpen={() => {
            setPlaySheet(false);
            setChallenges(true);
          }}
        />
      )}
      <p className="note">{t('ui.hub.quickLater')}</p>
    </>
  );
  /**
   * Opens the «Грати» sheet; «Ввести код» puts the cursor in the code field, and «З друзями» opens it at the room
   * (scenario audit r2 group 7 M-7: on a phone the sheet opened on «Проти ботів», «Створити кімнату» under its edge).
   */
  const openPlay = (at: 'code' | 'friends' | null = null): void => {
    setPlaySheet(true);
    if (at === 'code') requestAnimationFrame(() => codeInput.current?.focus());
    if (at === 'friends') {
      // Keyboard and screen reader start there too: focus on its heading (a free focus from the sheet's own start).
      requestAnimationFrame(() => {
        friendsMode.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
        friendsMode.current
          ?.querySelector<HTMLElement>('#friends-h')
          ?.focus({ preventScroll: true });
      });
    }
  };
  /** A room with friends opens from the hub (an invite, the last company): the code field has no part in it. */
  const leaveForFriends = (): void => {
    closeFork();
    choose('friends');
    setFieldJoin(false);
  };
  const company = onGather !== undefined && (
    <CompanyTile
      busy={busy}
      hidden={invited || returnShown}
      onGather={(seatsThen, friends) => {
        leaveForFriends();
        onGather(seatsThen, friends);
      }}
      onJoin={(c) => {
        leaveForFriends();
        onJoin(c);
      }}
    />
  );
  const toCode = (): void => {
    codeInput.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
    codeInput.current?.focus({ preventScroll: true });
  };
  // Menus clarity audit r1 M1: the subtitle names both ways the sheet offers, not the last one (after a match with
  // friends the hub read as «two buttons about friends and none to play alone»).
  const summary = t('ui.hub.playSub');
  const hubPlay = wide ? (
    <>
      <HubStage still={still} />
      <aside className="hub-side" aria-labelledby="hub-how">
        <h1 id="hub-how" tabIndex={-1}>
          {t('ui.hub.howPlay')}
        </h1>
        {/* Scenario audit r3 g1 M-2: on a laptop window (1366×657) the code field is below the panel's edge; this goes
            there, as the phone's «Ввести код» tile does. */}
        <Button
          variant="text"
          className="hub-side-code"
          data-testid="hub-side-code"
          onClick={toCode}
        >
          {t('ui.hub.enterCode')}
        </Button>
        {company}
        {modes}
      </aside>
    </>
  ) : (
    <section className="hub-play" aria-labelledby="hub-how">
      <HubStage still={still} />
      <h1 id="hub-how" className="hub-ask">
        {t('ui.hub.howPlay')}
      </h1>
      {/* Inert under the modal sheet; also hidden from the accessibility tree so its tiles are not
          buttons to find while the sheet is open. */}
      <div className="hub-play-actions" {...(playSheet ? { 'aria-hidden': true } : {})}>
        {/* З770, WCAG 2.5.3: the big line and the small one are the button's name together, so it can be said by voice as
            it reads. The space keeps the last word of one and the first of the other apart. */}
        <button
          type="button"
          className="rl-cta hub-play-hero"
          data-testid="hub-play"
          onClick={() => openPlay()}
        >
          <Icon name="dice" size={32} />
          <span className="hub-play-label">{t('ui.hub.play')}</span>{' '}
          <span className="sub">{summary}</span>
        </button>
        <div className="hub-tiles">
          <button type="button" className="hub-tile" onClick={() => openPlay('friends')}>
            <span className="hub-tile-icon teal" aria-hidden="true">
              <Icon name="people" />
            </span>
            <span className="hub-tile-text">
              <span className="hub-tile-title">{t('ui.hub.withFriends')}</span>{' '}
              <span className="hub-tile-desc">{t('ui.hub.createRoom')}</span>
            </span>
          </button>
          <button
            type="button"
            className="hub-tile"
            data-testid="hub-code"
            onClick={() => openPlay('code')}
          >
            <span className="hub-tile-icon honey" aria-hidden="true">
              <Icon name="key" />
            </span>
            <span className="hub-tile-text">
              <span className="hub-tile-title">{t('ui.hub.enterCode')}</span>{' '}
              <span className="hub-tile-desc">{t('ui.hub.enterCodeDesc')}</span>
            </span>
          </button>
        </div>
        {company}
      </div>
      <SheetOverlay
        open={playSheet}
        onClose={() => setPlaySheet(false)}
        title={t('ui.hub.play')}
        closeLabel={t('ui.common.close')}
        size="tall"
        testId="play-sheet"
      >
        <div className="hub-modes">{modes}</div>
      </SheetOverlay>
    </section>
  );
  const landscape = layout === 'phoneLandscape';
  const quiet = (fork && onFirstGame !== undefined) || sub !== null || notice !== null;
  /** З940: on a phone it stands after «Грати» and its tiles: at 360 px it pushed them all under the bar. */
  const consent = <ConsentCard hidden={quiet} />;
  const cards = (
    <>
      <DeletionBanner />
      <HubNews hidden={tab === 'skins'} onAchievements={setFreshAch} />
      <ModerationNotice />
      <GuestBanner
        covered={sub !== null && wide}
        onOpen={() => {
          setProfileFocus(true);
          setTab('profile');
        }}
      />
      <LeagueSummary />
      <AwayResult recheck={notice} again={returnFailed} hidden={returnShown} />
      {/* Menus clarity audit r1 M12: not behind an open hub screen (a desktop panel) and not beside a room error, where
          readers took the question for part of the error. */}
      <LegalUpdated hidden={quiet} />
      {wide && consent}
      {/* З800: from the second match on, and not while a match waits for the player. */}
      <InstallCard hidden={quiet || returnShown || newcomer !== false} />
    </>
  );
  // Group 4 M3: a friend's room invite reaches every hub screen, not only «Грати». One banner at a time, so the
  // inbox is asked once per poll; over a destination it floats above the page or the panel.
  const inbox = (
    <InboxBanner
      onRequests={setRequests}
      onOpen={setInvited}
      onJoin={(c) => {
        if (busy) return;
        if (fork) forkOnJoin.current = true;
        setSettings(false);
        setTab('play');
        choose('friends');
        setFieldJoin(false);
        onJoin(c);
      }}
    />
  );
  /** З942: while a match on the server waits and can be reached, its card is the only one above «Грати»; this one follows the tiles. */
  const deviceCard = onDevice !== undefined && (
    <DeviceCard
      offline={noNetwork}
      failed={notice === 'network'}
      busy={busy}
      onContinue={() => {
        closeFork();
        setFieldJoin(false);
        onDevice('saved');
      }}
    />
  );
  // One shell for every state, so the bar keeps its focus and the hub its scroll when a destination opens. Under a
  // panel only the hub's content is inert: the rail and the bar stay live (round 2 re-audit H8).
  const hidden = sub !== null && wide ? { inert: true, 'aria-hidden': true } : {};
  return (
    <>
      {sub !== null && wide && (
        // A new destination is a new panel: its title takes focus and Esc returns to the control that opened it.
        <HubPanel key={sub.label} label={sub.label}>
          {sub.el}
        </HubPanel>
      )}
      {onChallenge !== undefined && (
        <ChallengeSheet
          open={challenges}
          busy={busy}
          device={!cut ? null : deviceOnly ? 'only' : challengeHere}
          onDevice={setChallengeHere}
          onClose={() => setChallenges(false)}
          onStart={(id) => {
            closeFork();
            setFieldJoin(false);
            // Back on the hub, which shows a failed start.
            setChallenges(false);
            if (cut && (deviceOnly || challengeHere)) onDevice?.({ kind: 'challenge', id });
            else onChallenge(id);
          }}
          onDaily={
            onDevice &&
            ((what) => {
              closeFork();
              setFieldJoin(false);
              setChallenges(false);
              onDevice(what === 'saved' ? what : { kind: 'daily', day: what });
            })
          }
        />
      )}
      {onDevice !== undefined && (
        <TogetherSheet
          open={together}
          busy={busy}
          onClose={() => setTogether(false)}
          onStart={(setup) => {
            closeFork();
            setFieldJoin(false);
            // Back on the hub, which shows a failed start.
            setTogether(false);
            onDevice(setup);
          }}
        />
      )}
      <div className={rail ? 'hub-shell hub-shell-rail' : 'hub-shell'}>
        {sub !== null && (
          <div
            className={`hub-inbox-float${wide ? ' over-panel' : ''}${rail ? ' beside-rail' : ''}`}
          >
            {inbox}
          </div>
        )}
        {rail && (
          <HubRail
            current={current}
            onSelect={select}
            onSettings={() => setSettings(true)}
            settingsOpen={settings}
            requests={requests}
            achievements={freshAch}
          />
        )}
        {page ? (
          <Suspense fallback={null}>{sub.el}</Suspense>
        ) : (
          <main
            className={`${
              wide
                ? 'screen home hub-home wide'
                : landscape
                  ? 'screen home hub-home landscape'
                  : 'screen home hub-home'
            }${fork && onFirstGame !== undefined ? ' forking' : ''}`}
            style={{ '--hub-water': still.water } as CSSProperties}
            {...hidden}
          >
            <header className="hub-head">
              <p className="wordmark" aria-hidden="true">
                {BRAND}
              </p>
              {!rail && <SettingsButton onClick={() => setSettings(true)} />}
            </header>
            <HubProgress onOpen={() => select('profile')} />
            {notice !== null &&
              !fieldJoin &&
              // Network audit r3 M2: beside the return card, its own code's «started» or «gone» says nothing new.
              !(
                (notice === 'matchStarted' ||
                  notice === 'matchStartedRematch' ||
                  notice === 'matchLeft' ||
                  notice === 'roomGone') &&
                returnShown
              ) &&
              // Scenario audit r7 g3 L-1 (З428): the waiting room was not left to close; its match goes on (the
              // return card says so), so «за 30 хв партію так і не почали» would be wrong.
              !(notice === 'expired' && returnShown) &&
              // З942: «Немає інтернету. Можна зіграти…» already says it.
              !(notice === 'network' && deviceOnly && !deviceSaved) && (
                <>
                  <Banner tone="hint" role="alert" testId="notice">
                    {t(NOTICE[notice], { email: OPERATOR_EMAIL })}
                  </Banner>
                  {notice === 'roomFullAsk' && (
                    <p className="meta" data-testid="notice-hint">
                      {t('ui.room.fullAsk')}
                    </p>
                  )}
                </>
              )}
            {onReturn !== undefined && (
              <ReturnBanner
                busy={busy}
                followUp={matchLost}
                {...((notice === 'network' || notice === 'serverBusy') && onReachable !== undefined
                  ? { onReachable }
                  : {})}
                onShown={setReturnShown}
                onReturnFailed={() => setReturnFailed((n) => n + 1)}
                onGone={() => setReturnFailed((n) => n + 1)}
                onReturn={(id) => {
                  closeFork();
                  setFieldJoin(false);
                  onReturn(id);
                }}
              />
            )}
            {!(returnShown && !noNetwork) && deviceCard}
            {sub === null && inbox}
            {!landscape && cards}

            {fork && onFirstGame !== undefined && (
              <Fork
                track={trackFork}
                diffCard={<CardSeen card="diff" />}
                onClose={() => setFork(false)}
                onDone={(next) => {
                  setFork(false);
                  // З980: the first game needs the server; what a match on the device is stands beside its button.
                  if (deviceOnly) {
                    if (!wide) openPlay();
                  } else if (next === 'firstGame') {
                    setFieldJoin(false);
                    onFirstGame();
                  } else startBots(false);
                }}
              />
            )}

            {hubPlay}
            {returnShown && !noNetwork && deviceCard}
            {/* A phone on its side has room for «Грати» or for these cards, not both: «Грати» first (H12). */}
            {landscape && cards}
            {!wide && consent}
            {/* З720: last on the page, so «Грати» stays where it was. */}
            <NewsCard
              newcomer={newcomer}
              hidden={(fork && onFirstGame !== undefined) || notice !== null || returnShown}
              onOpen={(to) => {
                if (to === 'settings') setSettings(true);
                else if (to === 'challenges') setChallenges(true);
                else if (to !== 'play') select(to);
                else if (wide) document.getElementById('hub-how')?.focus();
                else openPlay();
              }}
            />
          </main>
        )}
        {!rail && !(page && settings) && (
          <HubTabBar
            current={current}
            onSelect={select}
            requests={requests}
            achievements={freshAch}
          />
        )}
      </div>
    </>
  );
}
