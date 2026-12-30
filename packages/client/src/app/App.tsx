/**
 * App shell (#46): hub → waiting room → match. Holds one room connection; everything the screens show comes from
 * parsed server messages through the session reducer.
 */
import { appearanceMap } from '../profile/Worn.tsx';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { LoadingBoard } from '../match/LoadingBoard.tsx';
import { screenReaderOn } from '../settings/screenReader.ts';
import type { ChallengeId, ReactionId, ServerMessage, WireEvent } from '@rollisle/protocol';
import { isDay } from '@rollisle/protocol/day';
import {
  RoomConnection,
  inviteLink,
  isFirstGame,
  noteLastMatch,
  hubFailure,
  joinFailure,
  newRoomFailure,
  restartedReason,
  loadSeat,
  saveSeat,
  type RoomEnd,
  type RoomHandlers,
  type StoredSeat,
  type MatchLink,
} from '../net/connection.ts';
import type { DeviceRound, DeviceSetup } from '../device/deviceLink.ts';
import { drawNextField, fieldOnDevice } from '../offline/field.ts';
import { dropDeviceMatch, isDeviceMatch } from '../device/deviceMatch.ts';
import { ClockStopped } from '../match/clockStopped.ts';
import { pauseWaitsFor } from '../match/presence.ts';
import { inviteLineOf, type InvitedFriend, type InviteLine } from './inviteLine.ts';
import { withGuest } from '../net/guest.ts';
import { joinedHere, markNewcomerRoom, markWaited, wasNewcomerRoom } from '../net/lastResult.ts';
import { ActionOutbox } from '../net/outbox.ts';
import {
  isRoomMissing,
  LOBBY_REJOIN_WINDOW_MS,
  isLobbyLost,
  isMatchEnded,
  rejoinWithBackoff,
  RoomGoneError,
  lobbyGoneNotice,
  roomGoneTracker,
  serverAnswered,
} from '../net/rejoin.ts';
import {
  answeredStillThere,
  applyMessage,
  rejoinedSession,
  dismissedPlayOn,
  phaseOf,
  type RoomSession,
} from '../net/session.ts';
import { Home, NOTICE } from '../screens/Home.tsx';
import { OPERATOR_EMAIL } from '../legal/links.ts';
import type { SkinTrial } from '../net/shop.ts';
import {
  DEFAULT_BOTS,
  replayOptions,
  savePlayChoice,
  type SoloOptions,
} from '../screens/playChoice.ts';
import { WaitingRoom } from '../screens/WaitingRoom.tsx';
import {
  DEFAULT_ROOM_SKIN,
  drawable,
  drawRandomField,
  pickField,
  randomFieldOn,
  roomSkinPref,
  skinAnswered,
  type SkinWait,
  useRandomField,
  useRoomSkinPref,
} from '../skin/roomSkin.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { useMotionSettings } from '../motion/settings.ts';
import { audio, installAudio } from '../audio/engine.ts';
import { soundStore } from '../audio/settings.ts';
import { useSoundtrack } from '../audio/useSoundtrack.ts';
import { ENDPOINT, TOKENS } from './endpoint.ts';
import { askMyReturn, UNREACHABLE } from '../net/myMatch.ts';
import {
  findRematch,
  REMATCH_FIND_GRACE_MS,
  RESULTS_WINDOW_MS,
  type ResultsReturn,
} from '../net/rematchFind.ts';
import { importOrReloadOnce, reloadPage, retryImport } from './retryImport.ts';
import { watchSession } from './sessionCheck.ts';
import { siteOrigin } from './siteOrigin.ts';
import { deviceStorage, keepInTabOverReload, tabStorage } from './storage.ts';
import { matchSoon, warmField } from './warmUp.ts';
import { resumeAfterReload } from '../net/roomSdk.ts';
import { leftCodeIs, rememberLeftCode } from '../net/leftMatch.ts';
import { useOwnNick } from './ownNick.ts';
import { challengeOfMatch } from '../challenges/progress.ts';
import {
  callFromLocation,
  callFromUrl,
  createInviteLink,
  inviteFromUrl,
  openInvite,
} from '../net/invite.ts';
import { FIRST_GAME_LIMIT_MIN, FIRST_GAME_SEATS } from '../onboarding/Fork.tsx';
import {
  CLIENT_BUILD,
  followMatchBuild,
  followWithResume,
  noteServerBuild,
  onBuildCopy,
  reloadBuild,
  reloadOnce,
  resumeQuery,
  RELOADED_FOR_BUILD_KEY,
  serverBuildSeen,
  type Resume,
} from '../net/bundle.ts';
import { RematchHold, RematchWait } from '../screens/RematchWait.tsx';
import { FriendsApi, type Friend } from '../net/friends.ts';
import { useOnline } from '../net/online.ts';
import { watchTimeZone } from '../net/timeZone.ts';
import { OnlineSay } from '../plan/OnlineSay.tsx';
import { Banner } from '../ui/index.ts';
import { ConfirmModal } from '../ui/overlay/index.ts';

type View =
  | {
      readonly kind: 'home';
      readonly notice: RoomEnd | null;
      readonly busy: boolean;
      /** Backlog D09 (З454): a match whose server stopped answering; the hub asks for it again for a while. */
      readonly matchLost?: true;
    }
  /** «Реванш разом» (D19): the friend's link is accepted; waiting for that match to end. */
  | { readonly kind: 'rematchWait'; readonly invite: string }
  /** З463: the rematch started while this device had no connection; its seat is kept and the join is tried again. */
  | { readonly kind: 'rematchHold' }
  | {
      readonly kind: 'room';
      readonly session: RoomSession;
      readonly dropped: boolean;
      /** The server restarted or handed the match over: rejoining with backoff (#64). */
      readonly restoring?: boolean;
      /**
       * Network audit r2 N3: the server side is the trouble (it said it restarts, or it answers 5xx through the proxy),
       * so «Сервер оновлюється» is true. Otherwise the client cannot reach it and says «Відновлюємо зв'язок…».
       */
      readonly serverSide?: boolean;
      /** The results room closed (#93): the results stay on screen, without «Реванш». */
      readonly ended?: boolean;
    };

/** Long enough for a room's field to follow its lobby, short enough to finish before the host's «Старт». */
const WARM_FIELD_AFTER_MS = 500;

// PixiJS loads only with the match screen, so the hub and the waiting room stay light (spike #8: weak phones).
// A dropped request on a bad network tries again before the crash screen (compat audit r1 M2), then reloads the page
// once where the browser will not fetch the failed module again (r2 N1).
const importMatchScreen = () => import('../screens/MatchScreen.tsx');
const MatchScreen = lazy(async () => ({
  default: (
    await importOrReloadOnce(importMatchScreen, tabStorage(), keepInTabOverReload, reloadPage)
  ).MatchScreen,
}));

/** Drops the invite (`/r/CODE?i=…` or `?room=`) from the address bar once used, so a reload does not join again. */
/** How long «Гравець не може приєднатися» stays up. */
const CANNOT_JOIN_MS = 4000;
/** A room that starts by itself is given this long before its waiting room shows after all. */
const SELF_START_MS = 6000;

function clearInviteFromUrl(): void {
  if (callFromUrl(location.pathname) !== null) history.replaceState(null, '', '/');
  else if (callFromLocation(location.pathname, location.search) !== null)
    history.replaceState(null, '', location.pathname);
  else if (inviteFromUrl(location.pathname, location.search) !== null) {
    history.replaceState(null, '', location.pathname.startsWith('/r/') ? '/' : location.pathname);
  }
}

/** The `/c/` link no longer leads to a seat (used, expired, round 3 over): «Запрошення вже недійсне». */
const INVITE_GONE = { code: 403, message: 'invite unavailable' };
/**
 * A `/r/` link names a room, the player typed nothing: a room that is not there reads «Цієї кімнати вже немає», not
 * «Код невірний» (scenario audit r1 H-3). MATCHMAKE_INVALID_ROOM_ID maps to `roomGone`.
 */
const ROOM_GONE = { code: 522, message: 'room gone' };
/**
 * Scenario audit r2 group 3 H-2: the stored seat of a match played here is gone (the match ended while the tab was
 * away). The hub's «Поки тебе не було» card tells how it ended; «Попроси в друга новий код» would be wrong.
 */
const MATCH_ENDED = { matchEnded: true };
/** The stored seat is gone and a `/c/` link came with the page: the hub stays quiet while the link is followed. */
const LINK_NEXT = { linkNext: true };
/** З463: the player went elsewhere while a join was tried again; what they opened stays on screen. */
const WENT_ELSEWHERE = { wentElsewhere: true };

/** A link join: «no room with this code» becomes a gone room. */
async function linkJoin(join: () => Promise<RoomConnection>): Promise<RoomConnection> {
  try {
    return await join();
  } catch (e) {
    throw joinFailure(e) === 'codeInvalid' ? ROOM_GONE : e;
  }
}

/** Scenario audit r2 group 4 M-1: friends listed in the waiting room to call into it. */
const ROOM_FRIENDS_MAX = 6;

/** Scenario audit r5 g1 M-2: how long a link in a new tab waits for «is a match of mine running?». */
const MY_MATCH_WAIT_MS = 5_000;

export function App({
  startNotice = null,
}: {
  /** The hub's line when the launch opens on it (a «Покликати друга» link found gone during the onboarding). */
  readonly startNotice?: RoomEnd | null;
} = {}) {
  // #89: CSS reads the mode from <html data-motion> (reduced / none: opacity only).
  const motion = useMotionSettings();
  useEffect(() => {
    document.documentElement.dataset['motion'] = motion.mode;
  }, [motion.mode]);
  useEffect(() => installAudio(document, audio(), soundStore()), []);
  // Scenario audit r2 group 6 H-1: a session deleted or moved elsewhere starts this device over, not a silent guest.
  useEffect(() => watchSession(), []);
  // Spec §25 З1062: a player who already exists tells where the device is, for the quiet hours of notices.
  useEffect(() => watchTimeZone(ENDPOINT, TOKENS), []);
  // Sound audit r2 L2 (D400): «Без анімацій» and «Швидкі» rule the sound in the hub and menus too, not from a match on.
  useEffect(() => {
    audio().setMode(motion.mode);
  }, [motion.mode]);
  const { t } = useI18n();
  /** Network audit r1 M1: an offline device is told «Відновлюємо зв'язок…», not that the server updates. */
  const online = useOnline();
  const [view, setView] = useState<View>({ kind: 'home', notice: null, busy: true });
  // Round-3 audit u4 M2: the own nick for the own seat (the room hides a 13–17 nick from everyone, D191).
  const ownNick = useOwnNick(view.kind === 'room');
  // #72: a tab on an old build's copy (/b/<build>/) goes back to the current client once no match holds it there.
  const backToCurrent = view.kind === 'home' && !view.busy && onBuildCopy(import.meta.env.BASE_URL);
  useEffect(() => {
    if (backToCurrent) location.replace(`${location.origin}/${location.search}`);
  }, [backToCurrent]);
  // Network audit r7 M3 (spec §25 З394): after a rollback (or a rollout while the tab stayed open) the server runs
  // another build; on the hub, never in a match, the page reloads once to get the client of that build.
  // Not over a hub notice (it says why the player is here) and not offline (the reload would show the browser's error).
  const reloadFor =
    view.kind === 'home' && !view.busy && view.notice === null && online
      ? reloadBuild(serverBuildSeen(), CLIENT_BUILD, import.meta.env.BASE_URL)
      : null;
  useEffect(() => {
    if (reloadFor === null) return;
    // Once per pair of builds: two slots of a rollout or a page from the cache do not loop, a later rollback still
    // reloads. Already tried (or no storage that outlives the reload): the hub says «Гру оновлено» instead.
    const once = reloadOnce(tabStorage().getItem(RELOADED_FOR_BUILD_KEY), CLIENT_BUILD, reloadFor);
    if (once.reload && keepInTabOverReload(RELOADED_FOR_BUILD_KEY, once.next)) location.reload();
    else setView({ kind: 'home', notice: 'versionMismatch', busy: false });
  }, [reloadFor]);
  /** #93 rematch: the new room to follow, set by `rematchRoom`. */
  const [rematchTo, setRematchTo] = useState<string | null>(null);
  const conn = useRef<MatchLink | null>(null);
  /** Messages that arrive before the connection resolves (Colyseus sends `joined` during the join). */
  const early = useRef<ServerMessage[]>([]);
  const inRoom = useRef(false);
  /** Options of a «Проти ботів» start, waiting for the solo room's lobby (#93); with a trial skin for «Спробувати з ботами». */
  const pendingSolo = useRef<(SoloOptions & { readonly trial?: SkinTrial }) | null>(null);
  /** Round-5 audit ui-4 L7: the solo match with bots on screen came from «Почати з ботами» with these; null = any other room. */
  const [lastSolo, setLastSolo] = useState<{
    readonly seats: number;
    readonly options: SoloOptions;
  } | null>(null);
  /** Spec §25 З980: how the match on this device was set, for «Нова гра» after it; null = any other room. */
  const [lastDevice, setLastDevice] = useState<DeviceSetup | null>(null);
  /** Spec §25 З1000: the people round this device in its match; null = one player. */
  const [deviceRound, setDeviceRound] = useState<DeviceRound | null>(null);
  /** `lastSolo` for effects that must not re-run when it changes (the rematch join). */
  const soloShape = useRef(lastSolo);
  useEffect(() => {
    soloShape.current = lastSolo;
  }, [lastSolo]);
  /**
   * Spec §25 З772: a room that starts by itself shows the board's loading place, not a waiting room for a blink. A start
   * the server did not take gives the waiting room back after SELF_START_MS.
   */
  const [selfStart, setSelfStart] = useState(false);
  useEffect(() => {
    if (!selfStart || view.kind !== 'room') return;
    const id = window.setTimeout(() => setSelfStart(false), SELF_START_MS);
    return () => window.clearTimeout(id);
  }, [selfStart, view.kind]);
  /** A solo start waits for the room's answer to its skin (the check is async), so the match deals on that field. */
  const skinWait = useRef<SkinWait | null>(null);
  /** StrictMode runs the first-load effect twice in dev; a second rejoin would replace the first socket. */
  const started = useRef(false);
  /** Listeners of `events` messages (the match screen's event queue). */
  const eventListeners = useRef(new Set<(seq: number, events: readonly WireEvent[]) => void>());
  const feed = useCallback((listener: (seq: number, events: readonly WireEvent[]) => void) => {
    eventListeners.current.add(listener);
    return () => {
      eventListeners.current.delete(listener);
    };
  }, []);

  /** Network audit r1 L4: actions the room has not answered yet, sent again after a rejoin (net/outbox.ts). */
  const outboxRef = useRef<ActionOutbox | null>(null);
  outboxRef.current ??= new ActionOutbox();
  const outbox = outboxRef.current;
  /** Set by a rejoin: the outbox goes once the new connection holds the room's welcome and state. */
  const resend = useRef<{ seat: number | null; seq: number | null } | null>(null);
  const flushOutbox = (): void => {
    const r = resend.current;
    const c = conn.current;
    if (r === null || c === null || r.seat === null || r.seq === null) return;
    resend.current = null;
    // Taps made while the connection was down go now, with their ids (the room answers a repeat once).
    for (const e of outbox.due(r.seat, r.seq, Date.now())) c.sendAction(e.seat, e.action, e.id);
  };
  /** Network audit r1 L2: the room said a restart is coming; its close then means the restart, not expiry. */
  const movingNoticed = useRef(false);
  const handlers: RoomHandlers = {
    onMessage: (msg) => {
      if (msg.type === 'notice' && msg.notice.kind === 'serverMoving') movingNoticed.current = true;
      if (msg.type === 'build') noteServerBuild(msg.serverBuild);
      if ((msg.type === 'accepted' || msg.type === 'rejected') && msg.clientActionId !== null)
        outbox.settle(msg.clientActionId);
      const r = resend.current;
      if (r !== null && msg.type === 'welcome') r.seat = msg.seat;
      if (r !== null && msg.type === 'state') {
        r.seq = msg.state.seq;
        flushOutbox();
      }
      if (msg.type === 'events') {
        for (const l of eventListeners.current) l(msg.seq, msg.events);
      }
      if (msg.type === 'rematchRoom') setRematchTo(msg.roomId);
      // Network audit r3 H2: until when this seat's rematch vote runs (its countdown), for a drop on the results.
      if (msg.type === 'rematch') {
        const me = mySeatRef.current;
        rematchUntil.current =
          me !== null && msg.ready.some((s) => s === me) ? Date.now() + msg.msLeft : null;
        // Network audit r4 H1: a running vote keeps the results room open until its countdown ends.
        resultsOpenUntil.current = Math.max(
          resultsOpenUntil.current ?? Date.now() + RESULTS_WINDOW_MS,
          Date.now() + msg.msLeft,
        );
      }
      // A vote belongs to one results screen: a new room's welcome (the rematch, a solo match) starts without it.
      if (msg.type === 'welcome' || (msg.type === 'notice' && msg.notice.kind === 'rematchFailed'))
        rematchUntil.current = null;
      // З461: a failed rematch opens the vote anew for the whole window. Told again after a drop, it proves nothing.
      if (
        msg.type === 'notice' &&
        msg.notice.kind === 'rematchFailed' &&
        msg.notice.again &&
        sawPlaying.current !== null
      )
        resultsOpenUntil.current = Date.now() + RESULTS_WINDOW_MS;
      if (!inRoom.current) {
        early.current.push(msg);
        return;
      }
      setView((v) =>
        v.kind === 'room'
          ? {
              ...v,
              session: applyMessage(v.session, msg),
              // A rejoin's welcome after the join resolved: the held screen is live again (N11).
              ...((msg.type === 'welcome' || msg.type === 'lobby') && v.restoring === true
                ? { restoring: false }
                : {}),
            }
          : v,
      );
    },
    onDrop: () => {
      // Results keep the SDK default: a finished match is not restored, only reconnected in place.
      if (phaseRef.current === 'match' && !finishedRef.current) conn.current?.shortenReconnect();
      setView((v) => (v.kind === 'room' ? { ...v, dropped: true } : v));
    },
    onReconnect: () => setView((v) => (v.kind === 'room' ? { ...v, dropped: false } : v)),
    onLeave: (closed) => {
      const reason = restartedReason(closed, movingNoticed.current);
      const serverSaid = movingNoticed.current;
      movingNoticed.current = false;
      conn.current = null;
      inRoom.current = false;
      const seat = loadSeat(tabStorage());
      // #93: a finished match's room closes after the results window; the results stay, nothing to rejoin.
      if (finishedRef.current) {
        saveSeat(tabStorage(), null);
        // Network audit r3 H2: a seat that voted for the rematch and dropped for long enough that this room closed
        // already has a seat in the rematch; the hub's `/api/me/match` names it once it runs.
        const until = rematchUntil.current;
        rematchUntil.current = null;
        const settle = (): void => {
          if (reason === 'network' && until !== null) {
            const gen = generation.current;
            setView((v) => (v.kind === 'room' ? { ...v, dropped: true } : v));
            void findRematch(ENDPOINT, seat?.matchId ?? null, until + REMATCH_FIND_GRACE_MS, {
              token: () => TOKENS.get(),
              now: Date.now,
              sleep: (ms) => new Promise((r) => window.setTimeout(r, ms)),
              stopped: () => generation.current !== gen,
            }).then((id) => {
              if (generation.current !== gen) return;
              if (id !== null) setRematchTo(id);
              else setView((v) => (v.kind === 'room' ? { ...v, dropped: false, ended: true } : v));
            });
            return;
          }
          setView((v) => (v.kind === 'room' ? { ...v, dropped: false, ended: true } : v));
        };
        // Network audit r4 H1, M1: a drop longer than the room's reconnect window, while the results room is still
        // open: come back into it. A vote given counts again, «Реванш» can still be pressed; a closed room settles.
        const open = resultsOpenUntil.current;
        if (reason === 'network' && seat !== null && open !== null && open > Date.now()) {
          setView((v) => (v.kind === 'room' ? { ...v, dropped: true } : v));
          void restore.current(seat, false, false, { until: open, settle });
          return;
        }
        settle();
        return;
      }
      // A match outlives a server restart (#64, D81): keep the screen, show the banner and rejoin. The waiting room
      // holds a dropped seat for minutes (scenario audit r1 C-1): the host who switched apps comes back into it.
      const rejoinable = phaseRef.current === 'match' || phaseRef.current === 'lobby';
      if (reason === 'network' && seat !== null && rejoinable) {
        setView((v) =>
          v.kind === 'room' ? { ...v, dropped: false, restoring: true, serverSide: serverSaid } : v,
        );
        void restore.current(seat, phaseRef.current === 'lobby', serverSaid);
        return;
      }
      setView({ kind: 'home', notice: reason, busy: false });
    },
  };
  // Handlers read state through setView only, so one stable copy is enough.
  const stable = useRef(handlers).current;
  /** Phase of the room on screen, for the leave handler. */
  const phaseRef = useRef<string | null>(null);
  /** The match on screen has ended (results), for the leave handler. */
  const finishedRef = useRef(false);
  /** This tab's seat in the room on screen, for the rematch vote (network audit r3 H2). */
  const mySeatRef = useRef<number | null>(null);
  /** Until when this seat's rematch vote runs (ms since the epoch), or null without a vote. */
  const rematchUntil = useRef<number | null>(null);
  /** Network audit r4 H1: until when the results room on screen may still be open (ms since the epoch). */
  const resultsOpenUntil = useRef<number | null>(null);
  /** З461: the match this client was connected to while it still ran. */
  const sawPlaying = useRef<string | null>(null);
  /** Bumped when the player leaves on purpose, so a running rejoin stops. */
  const generation = useRef(0);
  const restore = useRef(
    async (
      seat: StoredSeat,
      lobby = false,
      serverSaid = false,
      results?: ResultsReturn,
    ): Promise<void> => {
      const gen = generation.current;
      early.current = [];
      resend.current = { seat: null, seq: null };
      const roomGone = roomGoneTracker(serverSaid);
      /** The server side refused (5xx other than «no such room») during this rejoin: it restarted or moved. */
      let serverSideSeen = serverSaid;
      try {
        const c = await rejoinWithBackoff(
          async () => {
            try {
              return await withGuest(ENDPOINT, TOKENS, (token) =>
                RoomConnection.rejoin(ENDPOINT, seat, tabStorage(), stable, token),
              );
            } catch (e) {
              // «No such room» (522) says nothing about an update: a match that ended answers it too (N7).
              const serverSide = serverSaid || (serverAnswered(e) && !isRoomMissing(e));
              serverSideSeen ||= serverSide;
              setView((v) =>
                v.kind === 'room' && v.restoring === true && v.serverSide !== serverSide
                  ? { ...v, serverSide }
                  : v,
              );
              // Backlog C15, D08 (З459): the server says the match ended for good: no need to wait out the 15 s.
              if (isMatchEnded(e)) throw new RoomGoneError(true);
              // Lobby crash (З512): the waiting room was lost with a server crash: «Сервер оновився…» at once.
              if (isLobbyLost(e)) {
                serverSideSeen = true;
                throw new RoomGoneError();
              }
              // A server that answers rebuilt its rooms before it listened (#64): a room it keeps saying it does not
              // have is gone (a match that ended meanwhile, a waiting room lost with a crash), not coming back.
              if (roomGone(e, Date.now())) throw new RoomGoneError();
              // A results room is never rebuilt: one it does not have has closed.
              if (results !== undefined && isRoomMissing(e)) throw new RoomGoneError();
              throw e;
            }
          },
          () => generation.current !== gen,
          undefined,
          results !== undefined
            ? Math.max(0, results.until - Date.now())
            : lobby
              ? LOBBY_REJOIN_WINDOW_MS
              : undefined,
        );
        if (generation.current !== gen) {
          void c?.leave();
          return;
        }
        if (c === null) {
          if (results !== undefined) results.settle();
          else if (lobby) {
            // Scenario audit r4 g1 (PR 818 Low): the window is the room's whole life, so a waiting room is gone by its
            // end. Offline to the last try, «Немає зв'язку» vanished with the network and nothing said the room closed.
            saveSeat(tabStorage(), null);
            setView({ kind: 'home', notice: lobbyGoneNotice(serverSideSeen), busy: false });
          } else setView({ kind: 'home', notice: 'network', busy: false });
          return;
        }
        conn.current = c;
        // A results drop cleared the stored seat; back in the room, a reload or a second drop needs it again.
        if (results !== undefined) saveSeat(tabStorage(), seat);
        // The welcome and state of the rejoin replace the local match (D167); the screen resets its event queue.
        const messages = early.current;
        early.current = [];
        inRoom.current = true;
        setView((v) => ({
          kind: 'room',
          session: rejoinedSession(
            v.kind === 'room' ? v.session : null,
            c.matchId,
            messages,
            wasNewcomerRoom(c.matchId),
          ),
          dropped: false,
          // Network audit r2 N11: a held match screen is not live until the room's own welcome (and state) came.
          restoring:
            v.kind === 'room' &&
            v.session.matchId === c.matchId &&
            phaseOf(v.session) === 'match' &&
            !messages.some((m) => m.type === 'welcome'),
        }));
        // The welcome and state may have come before the join resolved, or come now.
        flushOutbox();
      } catch (e) {
        // The player left on purpose meanwhile: the seat and the view belong to what they did next.
        if (generation.current !== gen) return;
        // The results stay on screen as they were before the drop.
        if (results !== undefined) {
          results.settle();
          return;
        }
        // #72: the match runs on an older server build; its client copy takes the tab, the seat stays stored.
        if (joinFailure(e) === 'versionMismatch' && (await followMatchBuild(e))) return;
        saveSeat(tabStorage(), null);
        const failure = joinFailure(e);
        // Network audit r2 N7, N8: a match that is gone ended while the player was away (the hub tells its result);
        // a waiting room that is gone was closed by a server restart. «Попроси в друга новий код» fits neither.
        // Only the 522 path: a seat the server refused (403, 404, 410) keeps its own notice.
        // Backlog C15 (З459): a waiting room whose match started and ended without this player is told by the hub's
        // «Поки тебе не було» card (З455), not «Кімната закрилася».
        const ended = e instanceof RoomGoneError && e.ended;
        const notice = !(e instanceof RoomGoneError)
          ? failure
          : lobby && !ended
            ? lobbyGoneNotice(serverSideSeen)
            : null;
        // Backlog D09 (З454): the match's server may come back (a slot down for half a minute): the card asks again.
        // A match that ended for good does not come back.
        const matchLost = e instanceof RoomGoneError && !lobby && !ended;
        setView({ kind: 'home', notice, busy: false, ...(matchLost ? { matchLost: true } : {}) });
      }
    },
  );

  /**
   * Opens a room. `resume` says how to come back to it after a 426: the match runs on a server of another build
   * (network audit r3 H1), so its copy of the client takes the tab with the seat stored, or the code in the query.
   */
  /** «До списку» of a challenge: the hub opens with their list. */
  const [atChallenges, setAtChallenges] = useState(false);
  const enter = useCallback(
    async (connect: () => Promise<MatchLink>, resume?: Resume): Promise<void> => {
      setView({ kind: 'home', notice: null, busy: true });
      // З600: the match screen's code, already in the cache, is read in while the room answers. A failure here is
      // the lazy screen's to handle.
      void matchSoon()
        .then(importMatchScreen)
        .catch(() => undefined);
      resumeAfterReload(resumeQuery(resume) ?? null);
      outbox.clear();
      resend.current = null;
      // Any new room forgets the solo shape; a solo start sets it again right after calling this.
      setLastSolo(null);
      setLastDevice(null);
      setSelfStart(false);
      setAtChallenges(false);
      early.current = [];
      skinWait.current = null;
      inRoom.current = false;
      try {
        const c = await connect();
        conn.current = c;
        // A stored seat after a reload comes this way too (З633).
        const session = rejoinedSession(null, c.matchId, early.current, wasNewcomerRoom(c.matchId));
        early.current = [];
        inRoom.current = true;
        setView({ kind: 'room', session, dropped: false });
      } catch (e) {
        if (e === WENT_ELSEWHERE) return;
        // A failed solo start must not start the next room the player creates (PR 242 review).
        pendingSolo.current = null;
        // The page is leaving for the match's build: the hub stays busy until it goes.
        if (
          joinFailure(e) === 'versionMismatch' &&
          (await followWithResume(e, resume, tabStorage()))
        )
          return;
        const wait = (e as { rematchWait?: unknown } | null)?.rematchWait;
        if (typeof wait === 'string') {
          setView({ kind: 'rematchWait', invite: wait });
          return;
        }
        const general = resume?.seat === undefined ? newRoomFailure(e) : hubFailure(e);
        // Scenario audit r5 g2 L-5 (З449): the link of a match this device left with «Вийти».
        const failure =
          (general === 'matchStarted' || general === 'matchStartedRematch') &&
          resume?.code !== undefined &&
          leftCodeIs(deviceStorage(), resume.code)
            ? 'matchLeft'
            : general;
        setView({
          kind: 'home',
          notice: e === MATCH_ENDED || e === LINK_NEXT ? null : failure,
          busy: false,
        });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
    [],
  );

  /**
   * Follows a friend's link: a `/c/` call or rematch link, else a `/r/` room code. On first load, and from the tab of
   * the player's own waiting room (scenario audit r4 g1 H-1).
   */
  const followLink = useCallback(
    (code: string | null, call: string | null): void => {
      if (call !== null) {
        // issue 99 «Покликати друга» and «Реванш разом»: the link names the match only through the session (no crawler
        // learns it). A rematch link waits for that match to end; a call link joins the bot's seat now.
        void enter(
          () =>
            withGuest(ENDPOINT, TOKENS, async (token) => {
              const lead = await openInvite(ENDPOINT, token, call);
              if (lead === null) throw INVITE_GONE;
              if (lead.kind === 'rematch') throw { rematchWait: call };
              try {
                return await RoomConnection.joinCalled(
                  ENDPOINT,
                  lead.matchId,
                  call,
                  tabStorage(),
                  stable,
                  token,
                );
              } catch (e) {
                const why = joinFailure(e);
                throw why === 'network' || why === 'rateLimited' || why === 'versionMismatch'
                  ? e
                  : INVITE_GONE;
              }
            }),
          // Network audit r4 M3: the match runs on an older server; the copy of its build opens the link from `?call=`
          // (`/c/` is served at the root only).
          { call },
        );
      } else if (code !== null) {
        void enter(
          () =>
            linkJoin(() =>
              withGuest(ENDPOINT, TOKENS, (token) =>
                RoomConnection.joinByCode(ENDPOINT, code, tabStorage(), stable, token),
              ),
            ),
          { code },
        );
      }
    },
    [enter, stable],
  );
  /**
   * Scenario audit r4 g1 H-1: a friend's link opened in the tab of the player's own room. The seat comes back first;
   * then a waiting room goes over to the friend's (asking first when others wait there) and a match says why it stays.
   */
  const linkOver = useRef<{
    readonly code: string | null;
    readonly call: string | null;
    /** The stored seat's room: the link waits for that room only. */
    readonly matchId: string;
  } | null>(null);
  const [linkAsk, setLinkAsk] = useState<{
    readonly code: string | null;
    readonly call: string | null;
  } | null>(null);
  const [linkSkipped, setLinkSkipped] = useState(false);
  /** Leaves on purpose: in the waiting room the slot frees up; in a match a bot takes the seat (D158). */
  const leaveRoom = useCallback((): void => {
    const c = conn.current;
    conn.current = null;
    inRoom.current = false;
    generation.current += 1;
    saveSeat(tabStorage(), null);
    outbox.clear();
    resend.current = null;
    setView({ kind: 'home', notice: null, busy: false });
    void c?.leave();
  }, [outbox]);
  /** A challenge is over: its room closes at once (З950), and the table stays on screen under the outcome. */
  const endChallenge = useCallback((): void => {
    const c = conn.current;
    conn.current = null;
    inRoom.current = false;
    generation.current += 1;
    saveSeat(tabStorage(), null);
    // Decided: on the device there is nothing to go on with either (З980).
    if (c !== null && isDeviceMatch(c.matchId)) dropDeviceMatch(c.matchId);
    setView((v) =>
      v.kind === 'room' ? { ...v, dropped: false, restoring: false, ended: true } : v,
    );
    void c?.leave();
  }, []);
  /**
   * Postponed Low C20 (scenario audit r5 g1 L-4, spec §25 З481): a friend's code link from the player's own waiting
   * room joins the friend's room first and leaves the own one only once in. A refusal (full, started, a wrong code)
   * keeps the own room and says why there. The new room's messages wait until it is the room on screen.
   */
  const [linkFailed, setLinkFailed] = useState<RoomEnd | null>(null);
  const goToCodeKeepingRoom = useCallback(
    (code: string): void => {
      const own = conn.current;
      const ownGen = generation.current;
      let open = false;
      const held: ServerMessage[] = [];
      const gated: RoomHandlers = {
        onMessage: (msg) => {
          if (open) stable.onMessage(msg);
          else held.push(msg);
        },
        onLeave: (reason) => {
          if (open) stable.onLeave(reason);
        },
        onDrop: () => {
          if (open) stable.onDrop();
        },
        onReconnect: () => {
          if (open) stable.onReconnect();
        },
      };
      setLinkFailed(null);
      void withGuest(ENDPOINT, TOKENS, (token) =>
        RoomConnection.joinByCode(ENDPOINT, code, tabStorage(), gated, token),
      ).then(
        (next) => {
          // The own room went on its own meanwhile (or the player left it): this room is not wanted on top.
          if (generation.current !== ownGen || conn.current !== own) {
            void next.leave();
            return;
          }
          leaveRoom();
          const joined = held.find((m) => m.type === 'joined');
          if (joined?.type === 'joined')
            saveSeat(tabStorage(), { matchId: joined.matchId, seatToken: joined.seatToken });
          void enter(async () => {
            early.current = held.splice(0);
            open = true;
            return next;
          });
        },
        (e: unknown) => {
          if (generation.current === ownGen && conn.current === own)
            setLinkFailed(newRoomFailure(e));
        },
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `stable` and `enter` are stable; leaveRoom changes with the outbox only
    [leaveRoom, enter],
  );
  const goToLink = useCallback(
    (link: { readonly code: string | null; readonly call: string | null }): void => {
      if (link.call === null && link.code !== null && phaseRef.current === 'lobby') {
        goToCodeKeepingRoom(link.code);
        return;
      }
      leaveRoom();
      followLink(link.code, link.call);
    },
    [leaveRoom, followLink, goToCodeKeepingRoom],
  );
  const linkSession = view.kind === 'room' ? view.session : null;
  useEffect(() => {
    const link = linkOver.current;
    if (link === null || linkSession === null) return;
    if (linkSession.matchId !== link.matchId) {
      linkOver.current = null;
      return;
    }
    const phase = phaseOf(linkSession);
    const lobby = linkSession.lobby;
    if (phase === 'lobby' && lobby !== null) {
      linkOver.current = null;
      if (link.call === null && link.code === lobby.code) return;
      const to = { code: link.code, call: link.call };
      if (lobby.members.some((m) => m.slot !== lobby.you)) setLinkAsk(to);
      else goToLink(to);
    } else if (phase === 'match') {
      // `welcome` comes before the state: whether the match has ended is known only then.
      if (linkSession.state === null) return;
      linkOver.current = null;
      // The results of an ended match hold nothing: the link wins, as from an empty waiting room.
      if (linkSession.state?.status === 'finished') goToLink({ code: link.code, call: link.call });
      else setLinkSkipped(true);
    }
  }, [linkSession, goToLink]);
  // Back on the hub, the note of the match that kept this tab is done.
  const onHub = view.kind === 'home';
  useEffect(() => {
    if (!onHub) return;
    setLinkSkipped(false);
    setLinkAsk(null);
    setLinkFailed(null);
  }, [onHub]);

  // First load: rejoin the seat of this tab, else follow an invite link, else the hub.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const seat = loadSeat(tabStorage());
    const code = inviteFromUrl(location.pathname, location.search)?.code ?? null;
    const call = callFromLocation(location.pathname, location.search);
    clearInviteFromUrl();
    if (seat !== null) {
      if (code !== null || call !== null) linkOver.current = { code, call, matchId: seat.matchId };
      let callNext = false;
      void enter(
        async () => {
          try {
            return await withGuest(ENDPOINT, TOKENS, (token) =>
              RoomConnection.rejoin(ENDPOINT, seat, tabStorage(), stable, token),
            );
          } catch (e) {
            // No room came back: the link must not wait for one (a later return to this seat is the player's own).
            linkOver.current = null;
            // #72: the match runs on another server build; `enter` moves the tab to its client copy, the seat stays
            // stored (network audit r3 H1: one follow, with the seat).
            if (joinFailure(e) === 'versionMismatch') throw e;
            // A seat the room no longer knows is dropped, and an invite link opened in this tab still works.
            if (joinFailure(e) !== 'network') {
              saveSeat(tabStorage(), null);
              if (code !== null) {
                return linkJoin(() =>
                  withGuest(ENDPOINT, TOKENS, (token) =>
                    RoomConnection.joinByCode(ENDPOINT, code, tabStorage(), stable, token),
                  ),
                );
              }
              // Scenario audit r4 g1 H-1 review: a `/c/` link is followed too, with its own resume.
              if (call !== null) {
                callNext = true;
                throw LINK_NEXT;
              }
              if ((e as { code?: unknown } | null)?.code === 522 && joinedHere(seat.matchId))
                throw MATCH_ENDED;
            }
            throw e;
          }
        },
        { seat },
      ).then(() => {
        if (callNext) followLink(null, call);
      });
    } else if (call !== null || code !== null) {
      // Scenario audit r5 g1 M-2: a friend's link opened in a new tab while this session plays a match elsewhere. The
      // link would take the player out of it unseen; the hub says why it waits and offers the way back instead.
      const gen = generation.current;
      void (async () => {
        const token = await TOKENS.get().catch(() => null);
        // A server that does not answer in a few seconds does not hold the link back.
        const mine =
          token == null
            ? null
            : await Promise.race([
                askMyReturn(ENDPOINT, token, fetch, code),
                new Promise<typeof UNREACHABLE>((r) =>
                  setTimeout(() => r(UNREACHABLE), MY_MATCH_WAIT_MS),
                ),
              ]);
        // The player went somewhere meanwhile (the hub's «Повернутися в партію»): that choice stands.
        if (generation.current !== gen || conn.current !== null) return;
        if (mine !== null && mine !== UNREACHABLE && !mine.waiting) {
          // Scenario audit r7 group 3 L-2 (spec §25 З446): a link into the very match this player is in is no other
          // friend's link to wait with; the hub says so beside «Повернутися в партію».
          setView({
            kind: 'home',
            notice: mine.sameRoom === true ? 'linkSameMatch' : 'linkAfterMatch',
            busy: false,
          });
          return;
        }
        followLink(code, call);
      })();
    } else {
      setView({ kind: 'home', notice: startNotice, busy: false });
    }
  }, [enter, stable, startNotice, followLink]);

  // #93 rematch: leave the results room quietly and join the new match, where this session already has a seat.
  useEffect(() => {
    if (rematchTo === null) return;
    setRematchTo(null);
    const old = conn.current;
    conn.current = null;
    inRoom.current = false;
    const gen = ++generation.current;
    void old?.leave();
    const join = (): Promise<RoomConnection> =>
      withGuest(ENDPOINT, TOKENS, (token) =>
        RoomConnection.joinRematch(
          ENDPOINT,
          rematchTo,
          tabStorage(),
          stable,
          token,
          () => generation.current === gen,
        ),
      );
    // A rematch of a solo match is still that solo match: its results keep «Нова гра» (round-5 ui-4 L7).
    const solo = soloShape.current;
    // The rematch's room id is its match id, which the copy of another build rejoins by session (network audit r3 H1).
    void enter(
      async () => {
        try {
          return await join();
        } catch (e) {
          if (joinFailure(e) !== 'network') throw e;
          // З463: the network went at the very moment the rematch started. The room keeps the seat, so the join is
          // tried again here; before, the player landed on the hub and had to find «Повернутися в партію».
          setView({ kind: 'rematchHold' });
          const roomGone = roomGoneTracker(false);
          const c = await rejoinWithBackoff(
            () =>
              join().catch((again: unknown) => {
                if (roomGone(again, Date.now())) throw new RoomGoneError();
                throw again;
              }),
            () => generation.current !== gen,
          ).catch((last: unknown) => {
            if (generation.current !== gen) throw WENT_ELSEWHERE;
            // A rematch that is gone ended meanwhile: the hub tells its result, as after a rejoin (N7).
            throw last instanceof RoomGoneError ? MATCH_ENDED : last;
          });
          if (generation.current !== gen) throw WENT_ELSEWHERE;
          if (c === null) throw e;
          return c;
        }
      },
      { seat: { matchId: rematchTo, seatToken: null } },
    );
    if (solo !== null) setLastSolo(solo);
  }, [rematchTo, enter, stable]);

  // #68 «Пауза в соло»: the room hears when this tab goes to the background and comes back (a room with other people
  // pauses for it only when this is the last person at the table, spec §25 З401). A (re)join counts as a visible tab,
  // so a hidden one says so at once.
  const welcome = view.kind === 'room' ? view.session.welcome : null;
  // З1000: a shared device has nobody's seat while the table bids; the bots stop there too.
  const seated =
    view.kind === 'room' && deviceRound?.matchId === view.session.matchId
      ? true
      : (welcome?.seat ?? null) !== null;
  useEffect(() => {
    if (welcome === null || !seated) return;
    const report = (): void =>
      conn.current?.sendSeat({
        type: 'presence',
        state: document.hidden ? 'background' : 'foreground',
      });
    if (document.hidden) report();
    document.addEventListener('visibilitychange', report);
    return () => document.removeEventListener('visibilitychange', report);
  }, [welcome, seated]);

  // D209, D224 (issue 106 decision 6): personal ×2 timers, asked for once per seat in a match: at once when
  // «Я користуюсь скрінрідером» is on, otherwise when focus first comes into «План». The room keeps it (sticky).
  const a11yAsked = useRef<unknown>(null);
  const askA11yTempo = useCallback((): void => {
    if (welcome === null || welcome.seat === null || a11yAsked.current === welcome) return;
    a11yAsked.current = welcome;
    conn.current?.sendSeat({ type: 'a11yTempo' });
  }, [welcome]);
  useEffect(() => {
    if (screenReaderOn()) askA11yTempo();
  }, [askA11yTempo]);

  // #93 «Проти ботів»: once the solo room's lobby arrives, the host sends the chosen options and starts at once.
  // Issues 117/119: a host first asks for the field of their rooms, once per room and host (the room starts on the
  // default and gives it back when the host changes); before the start, which would refuse it.
  // A solo start sends «Старт» only once the room answered its skin (skinAnswered).
  const soloLobby = view.kind === 'room' ? view.session.lobby : null;
  const lobbyMatch = view.kind === 'room' ? view.session.matchId : null;
  const roomSkinNow = view.kind === 'room' ? view.session.roomSkin : DEFAULT_ROOM_SKIN;
  // Spec §25 З580: the soundtrack follows the field on screen; one this client cannot draw plays as it is drawn, as ua.
  const ownField = useRoomSkinPref();
  const soundSkin =
    view.kind === 'room' && phaseOf(view.session) !== 'connecting' ? roomSkinNow : ownField;
  useSoundtrack(drawable(soundSkin) ? soundSkin : DEFAULT_ROOM_SKIN);
  // З630: that field's first frame, once it has held a moment (a room says its host's field right after it opens).
  useEffect(() => {
    const id = window.setTimeout(() => void warmField(soundSkin), WARM_FIELD_AFTER_MS);
    return () => window.clearTimeout(id);
  }, [soundSkin]);
  const rejection = view.kind === 'room' ? view.session.lastRejection : null;
  const skinAsked = useRef<string | null>(null);
  /** Spec §25 З740: the room this device hosts on its own field; once its match runs, «Випадкове» draws the next one. */
  const ownFieldRoom = useRef<string | null>(null);
  /** The own field the room was last seen on: a room that gave it back (another host for a while) is asked once more. */
  const heldField = useRef<string | null>(null);
  const randomField = useRandomField();
  // The match a solo start went to: its lobby lives a moment and has nobody to invite (no invite link for it).
  const soloMatch = useRef<string | null>(null);
  useEffect(() => {
    if (soloLobby === null) return;
    if (soloLobby.host !== soloLobby.you) {
      ownFieldRoom.current = null;
      return;
    }
    const asked = `${soloLobby.code}:${soloLobby.host}`;
    const options = pendingSolo.current;
    if (options !== null) soloMatch.current = lobbyMatch;
    const trial = options?.trial;
    const skin = trial?.skin ?? roomSkinPref();
    // «Перша гра» starts itself on the default field and refuses another (#95).
    const firstGame = lobbyMatch !== null && isFirstGame(tabStorage(), lobbyMatch);
    ownFieldRoom.current = trial === undefined && !firstGame ? lobbyMatch : null;
    if (roomSkinNow === skin) heldField.current = skin;
    else if (options === null && heldField.current === skin) {
      heldField.current = null;
      skinAsked.current = null;
    }
    if (skinAsked.current !== asked && skin !== DEFAULT_ROOM_SKIN && !firstGame) {
      skinAsked.current = asked;
      conn.current?.sendHost(
        trial === undefined ? { type: 'skin', skin } : { type: 'skin', skin, trial: trial.token },
      );
      if (options !== null) skinWait.current = { skin, rejection };
    }
    if (options === null) return;
    if (!skinAnswered(skinWait.current, roomSkinNow, rejection)) return;
    skinWait.current = null;
    pendingSolo.current = null;
    // A refused trial (an error, a reconnect; the token lives 10 min) still plays, on the default field: a solo waiting
    // room has no line that would explain the stop.
    if (options.noTimers || options.calmPace || options.learningPace === true) {
      conn.current?.sendHost({
        type: 'settings',
        settings: {
          noTimers: options.noTimers,
          calmPace: options.calmPace,
          ...(options.learningPace === true ? { learningPace: true } : {}),
        },
      });
    }
    // Scenario audit r1 group 5 H4: «Нова гра» after this match plays the same clock and pace again.
    const played = soloLobby.settings;
    if (played !== undefined && trial === undefined) {
      setLastSolo((last) =>
        last === null
          ? last
          : // The lobby is read before this start's own settings land: a pace sent here counts too.
            {
              ...last,
              options: replayOptions(last.options, played, options.learningPace === true),
            },
      );
    }
    conn.current?.sendHost({ type: 'start' });
  }, [soloLobby, lobbyMatch, roomSkinNow, rejection]);
  const startedMatch =
    view.kind === 'room' && phaseOf(view.session) === 'match' ? view.session.matchId : null;
  useEffect(() => {
    if (startedMatch === null || ownFieldRoom.current !== startedMatch) return;
    ownFieldRoom.current = null;
    if (randomFieldOn()) drawRandomField();
  }, [startedMatch]);

  // #99: the waiting room's link comes from the invites API; until it answers (or if it fails) the bare code link.
  const lobbyCode = view.kind === 'room' ? (view.session.lobby?.code ?? null) : null;
  const roomId = view.kind === 'room' ? view.session.matchId : null;
  // Scenario audit r5 g2 L-5 (З449): the code this room had before its match started (the session forgets it then).
  const codeOfRoom = useRef<{ readonly matchId: string; readonly code: string } | null>(null);
  useEffect(() => {
    if (lobbyCode !== null && roomId !== null)
      codeOfRoom.current = { matchId: roomId, code: lobbyCode };
  }, [lobbyCode, roomId]);
  const [apiLink, setApiLink] = useState<{ readonly code: string; readonly link: string } | null>(
    null,
  );
  useEffect(() => {
    // Round 5 u4 L14: a solo room starts at once, and the link asked for it came back 409 (or 404 without a DB).
    if (lobbyCode === null || roomId === null || soloMatch.current === roomId) return;
    let live = true;
    void TOKENS.get()
      .then((token) => createInviteLink(ENDPOINT, token, roomId, siteOrigin()))
      .then((link) => {
        if (live && link !== null) setApiLink({ code: lobbyCode, link });
      });
    return () => {
      live = false;
    };
  }, [lobbyCode, roomId]);

  // D148: an invitee refused by the age gate; the host learns only that someone cannot join.
  const notice = view.kind === 'room' ? view.session.lastNotice : null;
  const [cannotJoin, setCannotJoin] = useState(false);
  useEffect(() => {
    if (notice?.notice.kind !== 'cannotJoin') return;
    setCannotJoin(true);
    const id = window.setTimeout(() => setCannotJoin(false), CANNOT_JOIN_MS);
    return () => window.clearTimeout(id);
  }, [notice]);

  // Backlog C15 (spec §25 З455): a waiting room this device sat in; if its match ends while the player is away (gone
  // before «Старт»), the hub tells the result as for a match whose screen opened here.
  const waitedRoom =
    view.kind === 'room' && phaseOf(view.session) === 'lobby' ? view.session.matchId : '';
  useEffect(() => {
    if (waitedRoom !== '') markWaited(waitedRoom);
  }, [waitedRoom]);
  // З633: the match remembers that its waiting room had a newcomer, for a reload of the page.
  const newcomerMatch =
    view.kind === 'room' && view.session.newcomerRoom && phaseOf(view.session) === 'match'
      ? view.session.matchId
      : '';
  useEffect(() => {
    if (newcomerMatch !== '') markNewcomerRoom(newcomerMatch);
  }, [newcomerMatch]);

  // Issue 110 decision 7: «Запросити» from a friend row opens a waiting room, then invites the friend to it.
  // З730: or the friends of the last company, all at once.
  const pendingFriends = useRef<readonly InvitedFriend[]>([]);
  const [inviteLine, setInviteLine] = useState<InviteLine | null>(null);
  /** Scenario audit r2 group 4 M-1: friends called from this waiting room, so their rows say «Запрошення надіслано». */
  const [invitedHere, setInvitedHere] = useState<{
    readonly roomId: string;
    readonly users: ReadonlySet<string>;
  } | null>(null);
  const inviteToRoom = useCallback((friends: readonly InvitedFriend[], room: string): void => {
    void TOKENS.get().then(async (token) => {
      if (token === null) return;
      const api = new FriendsApi(ENDPOINT, token);
      const answers = await Promise.all(
        friends.map(async (friend) => ({ friend, r: await api.inviteToRoom(friend.userId, room) })),
      );
      const sent = answers.flatMap(({ friend, r }) => ('ok' in r ? [friend] : []));
      if (sent.length > 0)
        setInvitedHere((prev) => ({
          roomId: room,
          users: new Set([
            ...(prev?.roomId === room ? prev.users : []),
            ...sent.map((f) => f.userId),
          ]),
        }));
      setInviteLine(inviteLineOf(answers.map(({ friend, r }) => ({ nick: friend.nick, r }))));
    });
  }, []);
  useEffect(() => {
    const friends = pendingFriends.current;
    if (friends.length === 0 || lobbyCode === null || roomId === null) return;
    pendingFriends.current = [];
    inviteToRoom(friends, roomId);
  }, [lobbyCode, roomId, inviteToRoom]);
  // Scenario audit r2 group 4 M-1: the viewer's friends, read per waiting room (not for a solo room).
  const [roomFriends, setRoomFriends] = useState<{
    readonly roomId: string;
    readonly friends: readonly Friend[];
    readonly seated: ReadonlySet<string>;
  } | null>(null);
  // Clarity audit r3 M13 (D443): read again when someone sits down or leaves, so a friend already in the room is
  // not offered «Запросити».
  const lobbyPeople = view.kind === 'room' ? (view.session.lobby?.members.length ?? 0) : 0;
  useEffect(() => {
    if (lobbyCode === null || roomId === null || soloMatch.current === roomId) return;
    let live = true;
    void TOKENS.get().then(async (token) => {
      if (token === null) return;
      const view = await new FriendsApi(ENDPOINT, token).load(roomId);
      if (live && view !== null)
        setRoomFriends({ roomId, friends: view.friends, seated: new Set(view.seated) });
    });
    return () => {
      live = false;
    };
  }, [lobbyCode, roomId, lobbyPeople]);
  // A room that never opened (refused, offline) must not invite the friend into the next one.
  const idleHome = view.kind === 'home' && !view.busy;
  useEffect(() => {
    if (idleHome) pendingFriends.current = [];
  }, [idleHome]);
  useEffect(() => {
    if (inviteLine === null) return;
    const id = window.setTimeout(() => setInviteLine(null), CANNOT_JOIN_MS);
    return () => window.clearTimeout(id);
  }, [inviteLine]);

  /** A waiting room of `seats` for these friends; the invites go once it opens. */
  const openRoomFor = (seats: number, friends: readonly InvitedFriend[]): void => {
    pendingSolo.current = null;
    pendingFriends.current = friends;
    void enter(() =>
      withGuest(ENDPOINT, TOKENS, (token) =>
        RoomConnection.create(ENDPOINT, seats, null, tabStorage(), stable, token),
      ),
    );
  };
  /** «Почати з ботами»: a solo room with these seats and options, remembered for «Нова гра» on its results. */
  const startSolo = (seats: number, options: SoloOptions): void => {
    pendingSolo.current = options;
    void enter(() =>
      withGuest(ENDPOINT, TOKENS, (token) =>
        RoomConnection.create(
          ENDPOINT,
          seats,
          options.limitMin ?? null,
          tabStorage(),
          stable,
          token,
        ),
      ),
    );
    setLastSolo({ seats, options });
    setSelfStart(true);
  };
  /** «Випробування» (spec §25 З950): the room lays the table and starts itself on join. */
  const startChallenge = (id: ChallengeId): void => {
    pendingSolo.current = null;
    void enter(() =>
      withGuest(ENDPOINT, TOKENS, (token) =>
        RoomConnection.createChallenge(ENDPOINT, id, tabStorage(), stable, token),
      ),
    );
    setSelfStart(true);
  };
  /**
   * Spec §25 З980: a match with bots or a challenge on this device, without the server; `'saved'` goes on with the
   * unfinished one. The code that runs it is loaded here.
   */
  const startDevice = (what: DeviceSetup | 'saved'): void => {
    pendingSolo.current = null;
    void enter(async () => {
      const { openDeviceMatch } = await retryImport(() => import('../device/deviceLink.ts'));
      const skin = await fieldOnDevice(roomSkinPref());
      const link = openDeviceMatch(what === 'saved' ? what : { setup: what, skin }, stable);
      setLastDevice(link.setup);
      setDeviceRound(link.round);
      noteLastMatch(tabStorage(), link.matchId);
      if (what !== 'saved') void drawNextField(skin);
      return link;
    });
    setSelfStart(true);
  };
  /** A solo match of the first game's shape without the preset (4 seats, 20 min, no timers). */
  const firstGameShape = (token: string | null): Promise<RoomConnection> => {
    pendingSolo.current = { noTimers: true, calmPace: false };
    return RoomConnection.create(
      ENDPOINT,
      FIRST_GAME_SEATS,
      FIRST_GAME_LIMIT_MIN,
      tabStorage(),
      stable,
      token,
    );
  };
  if (view.kind === 'rematchHold') {
    return (
      <RematchHold
        onHub={() => {
          generation.current += 1;
          setView({ kind: 'home', notice: null, busy: false });
        }}
      />
    );
  }
  if (view.kind === 'rematchWait') {
    return (
      <RematchWait
        invite={view.invite}
        onReady={(roomId) =>
          void enter(
            () =>
              withGuest(ENDPOINT, TOKENS, (token) =>
                RoomConnection.joinRematch(ENDPOINT, roomId, tabStorage(), stable, token),
              ),
            { seat: { matchId: roomId, seatToken: null } },
          )
        }
        onGone={() => setView({ kind: 'home', notice: 'inviteGone', busy: false })}
        onHub={() => setView({ kind: 'home', notice: null, busy: false })}
      />
    );
  }
  if (view.kind === 'home') {
    return (
      <Home
        notice={view.notice}
        busy={view.busy}
        matchLost={view.matchLost === true}
        onCreate={(seats, limitMin) => {
          pendingSolo.current = null;
          void enter(() =>
            withGuest(ENDPOINT, TOKENS, (token) =>
              RoomConnection.create(ENDPOINT, seats, limitMin, tabStorage(), stable, token),
            ),
          );
        }}
        onSolo={startSolo}
        onChallenge={startChallenge}
        onDevice={startDevice}
        atChallenges={atChallenges}
        onReachable={() =>
          setView((v) =>
            v.kind === 'home' && (v.notice === 'network' || v.notice === 'serverBusy')
              ? { ...v, notice: null }
              : v,
          )
        }
        onReturn={(matchId) => {
          // Network audit r1 H3: the room knows the seat by session; keep the match for a reload of this tab.
          const seat = { matchId, seatToken: null };
          void enter(
            async () => {
              let conn: RoomConnection;
              try {
                conn = await withGuest(ENDPOINT, TOKENS, (token) =>
                  RoomConnection.rejoin(ENDPOINT, seat, tabStorage(), stable, token),
                );
              } catch (e) {
                // Scenario audit r5 g3 H-1 (З386): the match ended while the hub was up; it is not «попроси новий код».
                // The card asks the server again and the hub tells the result (ReturnBanner, AwayResult).
                // As on page load: only a match this device played (a waiting room keeps the usual notice).
                if ((e as { code?: unknown } | null)?.code === 522 && joinedHere(matchId))
                  throw MATCH_ENDED;
                throw e;
              }
              saveSeat(tabStorage(), seat);
              return conn;
            },
            { seat },
          );
        }}
        onTrySkin={(trial) => {
          // D76, D208: one solo match with bots on the trial field, the room defaults otherwise.
          pendingSolo.current = { noTimers: false, calmPace: false, trial };
          void enter(() =>
            withGuest(ENDPOINT, TOKENS, (token) =>
              RoomConnection.create(ENDPOINT, DEFAULT_BOTS + 1, null, tabStorage(), stable, token),
            ),
          );
          setSelfStart(true);
        }}
        onFirstGame={() => {
          // #95 decision 4: the room's «Перша гра» preset. An account that already had its first game gets a 400;
          // it then plays a solo match of the same shape (4 seats, 20 min, no timers) without the preset.
          // The preset room starts itself on join: no host «Старт» to send.
          pendingSolo.current = null;
          void enter(() =>
            withGuest(ENDPOINT, TOKENS, async (token) => {
              try {
                return await RoomConnection.createFirstGame(ENDPOINT, tabStorage(), stable, token);
              } catch (e) {
                if ((e as { code?: unknown } | null)?.code !== 400) throw e;
                return firstGameShape(token);
              }
            }),
          );
          setSelfStart(true);
        }}
        // No waiting room yet: one with the host defaults (4 seats, the default limit), as «Створити кімнату».
        onInviteFriend={(userId, nick) => openRoomFor(4, [{ userId, nick: nick ?? null }])}
        onGather={openRoomFor}
        onJoin={(code) => {
          pendingSolo.current = null;
          void enter(
            () =>
              withGuest(ENDPOINT, TOKENS, (token) =>
                RoomConnection.joinByCode(ENDPOINT, code, tabStorage(), stable, token),
              ),
            { code },
          );
        }}
      />
    );
  }

  const { session, dropped } = view;
  const challenge = challengeOfMatch(session.matchId);
  const device = isDeviceMatch(session.matchId);
  const round = deviceRound?.matchId === session.matchId ? deviceRound : null;
  const restoring = view.restoring === true;
  // A device that knows it is offline is never told the server restarts (network audit r1 M1).
  const serverSide = view.serverSide === true && online;
  const phase = phaseOf(session);
  phaseRef.current = phase;
  finishedRef.current = session.state?.status === 'finished';
  // The results room stays open RESULTS_WINDOW_MS after the end (longer while a vote runs, see the `rematch` message).
  if (!finishedRef.current) resultsOpenUntil.current = null;
  else resultsOpenUntil.current ??= Date.now() + RESULTS_WINDOW_MS;
  // З461: the countdown shows only when this client saw the match end; after a drop or a reload it cannot know when.
  if (dropped || restoring) sawPlaying.current = null;
  else if (phase === 'match' && !finishedRef.current) sawPlaying.current = session.matchId;
  mySeatRef.current = session.welcome?.seat ?? null;
  // Scenario audit r7 group 3 (spec §25 З405): one who surrendered or watches neither holds nor lifts the pause; the
  // match screen tells them whom it waits for, no «Продовжити?» here.
  const pauseWaits =
    phase === 'match' && session.soloPaused && session.state !== null
      ? pauseWaitsFor(session.state.seats, session.presence, session.leftSeats, mySeatRef.current)
      : null;
  return (
    // Network audit r3 L3: under «Сервер оновлюється, годинник стоїть» the countdown rings stop too.
    <ClockStopped.Provider
      value={phase === 'match' && (session.storagePaused === true || (restoring && serverSide))}
    >
      {/* Scenario audit r2 group 3 L-5: a rejoin after a drop is still offline: «Зв'язок відновлено» waits for it. */}
      <OnlineSay dropped={dropped || restoring} />
      {(dropped ||
        (phase === 'lobby' && restoring) ||
        (phase === 'match' && restoring && !serverSide && !session.storagePaused)) && (
        <Banner tone="hint" className="banner">
          {t('ui.banner.reconnecting')}
        </Banner>
      )}
      {phase === 'match' && linkSkipped && !finishedRef.current && (
        <Banner tone="hint" className="banner" role="status" testId="link-skipped">
          {t('ui.room.linkAfterMatch')}
        </Banner>
      )}
      {phase === 'lobby' && linkFailed !== null && (
        <Banner tone="hint" className="banner" role="alert" testId="link-failed">
          {t(NOTICE[linkFailed], { email: OPERATOR_EMAIL })} · {t('ui.room.linkKeptRoom')}
        </Banner>
      )}
      <ConfirmModal
        open={phase === 'lobby' && linkAsk !== null}
        title={t('ui.room.linkAsk')}
        description={t('ui.room.linkAskWhy')}
        confirmLabel={t('ui.room.linkGo')}
        cancelLabel={t('ui.room.linkStay')}
        onConfirm={() => {
          if (linkAsk !== null) goToLink(linkAsk);
        }}
        onCancel={() => setLinkAsk(null)}
        testId="link-ask"
      />
      {phase === 'match' && (session.storagePaused || (restoring && serverSide)) && (
        <Banner tone="hint" className="banner">
          {t('ui.banner.serverRestore')}
        </Banner>
      )}
      {phase === 'match' && pauseWaits === null && (session.stillThere || session.soloPaused) && (
        <div
          role="alertdialog"
          aria-label={t('ui.solo.stillThere')}
          aria-describedby="still-there-why"
          className="rl-banner hint banner still-there"
        >
          <button
            type="button"
            data-testid="still-there"
            onClick={() => {
              conn.current?.sendSeat({ type: 'continue' });
              setView((v) =>
                v.kind === 'room' ? { ...v, session: answeredStillThere(v.session) } : v,
              );
            }}
          >
            {t('ui.solo.stillThere')}
          </button>
          {/* Scenario audit r2 group 5 M5: why it asks and what happens without an answer. */}
          <span id="still-there-why" className="meta" data-testid="still-there-why">
            {t(session.soloPaused ? 'ui.solo.pausedWhy' : 'ui.solo.stillThereWhy')}
          </span>
        </div>
      )}
      {phase === 'lobby' && (
        <p className="toast lobby-line" role="status" data-testid="cannot-join">
          {cannotJoin
            ? t('ui.room.cannotJoin')
            : inviteLine !== null
              ? t(inviteLine.key, { nick: inviteLine.nick ?? '' })
              : ''}
        </p>
      )}
      {phase !== 'match' && selfStart && (
        <main className="screen match-loading">
          <LoadingBoard />
        </main>
      )}
      {phase === 'lobby' && !selfStart && session.lobby !== null && (
        <WaitingRoom
          lobby={session.lobby}
          link={
            apiLink?.code === session.lobby.code
              ? apiLink.link
              : inviteLink(
                  { origin: siteOrigin(), pathname: location.pathname },
                  session.lobby.code,
                )
          }
          onStart={() => conn.current?.tapHost({ type: 'start' })}
          offline={dropped || restoring}
          onKick={(slot) => conn.current?.tapHost({ type: 'kick', slot })}
          onSettings={(settings) => conn.current?.tapHost({ type: 'settings', settings })}
          onSeats={(seats) => conn.current?.tapHost({ type: 'seats', seats })}
          paying={session.paying}
          watching={session.watching}
          onWatch={(allowed) => conn.current?.tapHost({ type: 'watch', allowed })}
          appearance={appearanceMap(session.lobbyAppearance, 'slot')}
          nicks={session.lobbyNicks}
          selfAlias={session.selfAlias}
          ownNick={ownNick}
          botLevel={session.lobbyBotLevel}
          skin={session.roomSkin}
          field={{
            random: randomField && session.roomSkin === ownField,
            onPick: (choice) => {
              const lobby = session.lobby;
              // The choice made here is the one this room was asked for: the effect above does not ask again.
              if (lobby !== null) skinAsked.current = `${lobby.code}:${lobby.host}`;
              conn.current?.tapHost({ type: 'skin', skin: pickField(choice, session.roomSkin) });
            },
          }}
          onLeave={leaveRoom}
          onSafety={async (slot, action) => {
            const token = await TOKENS.get();
            if (token === null) return false;
            return new FriendsApi(ENDPOINT, token).inRoom(session.matchId, slot, action);
          }}
          friends={
            roomFriends?.roomId === session.matchId
              ? roomFriends.friends
                  .filter((f) => f.status.kind !== 'inMatch' && !roomFriends.seated.has(f.userId))
                  // Online first, a short list: the code and the link stay the main way in.
                  .sort(
                    (a, b) =>
                      Number(b.status.kind === 'online') - Number(a.status.kind === 'online'),
                  )
                  .slice(0, ROOM_FRIENDS_MAX)
                  .map((f) => ({
                    userId: f.userId,
                    nick: f.nick,
                    invited:
                      invitedHere?.roomId === session.matchId && invitedHere.users.has(f.userId),
                  }))
              : []
          }
          onInviteFriend={(userId) => inviteToRoom([{ userId }], session.matchId)}
        />
      )}
      {phase === 'match' && (
        <Suspense
          fallback={
            // Redesign G3 (audit game feel H3): the board's loading place from the first frame, not an empty page.
            <main className="screen match-loading">
              <LoadingBoard />
            </main>
          }
        >
          <MatchScreen
            session={session}
            // З942: without a network nobody tells the nick of a player on this device («Гравець 1» in the log).
            ownNick={ownNick ?? (device ? t('ui.hud.you') : null)}
            feed={feed}
            send={(action) => {
              const seat = session.welcome?.seat;
              if (seat === null || seat === undefined) return;
              // While a rejoin runs there is no connection: the tap waits in the outbox.
              const id = conn.current?.sendAction(seat, action) ?? crypto.randomUUID();
              const seq = session.state?.seq;
              if (seq !== undefined) outbox.add({ id, seat, action, at: Date.now(), seq });
            }}
            onImBack={() => conn.current?.sendSeat({ type: 'imBack' })}
            onA11yTempo={askA11yTempo}
            // З1000: people round one device talk to each other.
            {...(round === null
              ? { onReact: (id: ReactionId) => conn.current?.sendReact(id) }
              : {})}
            onWatch={(allowed) => conn.current?.tapHost({ type: 'watch', allowed })}
            device={device}
            round={round}
            {...(challenge === null
              ? {}
              : {
                  challenge: {
                    id: challenge,
                    onEnd: endChallenge,
                    onStart: (id) => {
                      leaveRoom();
                      if (isDay(id)) startDevice({ kind: 'daily', day: id });
                      else if (device) startDevice({ kind: 'challenge', id });
                      else startChallenge(id);
                    },
                    onList: () => {
                      setAtChallenges(true);
                      leaveRoom();
                    },
                  },
                })}
            {...(view.ended === true || device
              ? {}
              : { onRematch: () => conn.current?.sendRematch() })}
            rematchOpenUntil={
              sawPlaying.current === session.matchId ? resultsOpenUntil.current : null
            }
            {...(view.ended === true && lastSolo !== null
              ? {
                  // Round-5 audit ui-4 L7: once the results room has closed (no «Реванш»), one tap to the same
                  // solo match again instead of only «На хаб».
                  onPlayAgain: () => {
                    leaveRoom();
                    startSolo(lastSolo.seats, lastSolo.options);
                  },
                }
              : {})}
            {...(device && lastDevice !== null
              ? {
                  onPlayAgain: () => {
                    leaveRoom();
                    startDevice(lastDevice);
                  },
                }
              : {})}
            onPlayOn={() =>
              setView((v) =>
                v.kind === 'room' ? { ...v, session: dismissedPlayOn(v.session) } : v,
              )
            }
            onLeave={() => {
              // Scenario audit r5 g2 L-5 (З449): «Вийти» from a running match while this seat still plays.
              const seat = session.welcome?.seat ?? null;
              const code = codeOfRoom.current;
              if (
                session.state?.status === 'playing' &&
                seat !== null &&
                session.state.seats[seat]?.status === 'active' &&
                code !== null &&
                code.matchId === session.matchId
              )
                rememberLeftCode(deviceStorage(), code.code);
              leaveRoom();
            }}
            onFriends={() => {
              savePlayChoice(deviceStorage(), 'friends');
              leaveRoom();
            }}
            onNewGame={() => {
              leaveRoom();
              void enter(() => withGuest(ENDPOINT, TOKENS, firstGameShape));
              setSelfStart(true);
            }}
          />
        </Suspense>
      )}
      {phase === 'connecting' && <Banner tone="hint" className="banner" />}
    </ClockStopped.Provider>
  );
}
