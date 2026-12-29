/**
 * Grey match screen: the PixiJS board and the player panel. Public marks (owners, levels, mortgages) and the panel
 * follow the server state at once; tokens follow the event queue (#50), which plays domain events within a time
 * budget and never holds the server or the buttons back (Z23).
 */
import { boardLooks } from '../board/looks.ts';
import { colors } from '../design/tokens.ts';
import { appearanceMap } from '../profile/Worn.tsx';
import { HintCard } from '../match/HintCard.tsx';
import { useHintAnalytics } from '../match/hintAnalytics.ts';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ClientIntent } from '@rollisle/protocol';
import { BoardCanvas } from '../board/BoardCanvas.tsx';
import { useBoardEvents, type EventFeed } from '../board/boardEvents.ts';
import { loadManifest, loadSkin } from '../skin/loadSkin.ts';
import { skinGroupVars } from '../skin/palette.ts';
import { hasSea, packUrl } from '../skin/roomSkin.ts';
import { retrySkinLoad } from '../skin/retryLoad.ts';
import { usePageEdge } from '../app/pageEdge.ts';
import { hubStill } from './HubStage.tsx';
import { skinSource } from '../skin/source.ts';
import { skinCardBadge, skinTerms, withSkinTerms } from '../skin/terms.ts';
import { LoadingBoard } from '../match/LoadingBoard.tsx';
import type { SkinManifest } from '@rollisle/skins';
import { playerOfSeat, type State } from '../board/model.ts';
import type { DroppedEvent, GameEvent, PlayedEvent } from '../events/eventQueue.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { bankruptLine } from '../match/bankruptCredit.ts';
import { TranslateProvider, useI18n } from '../i18n/I18nProvider.tsx';
import { ActionBar, firstGameCard, offerFor } from '../match/ActionBar.tsx';
import { AuctionCard } from '../match/AuctionCard.tsx';
import { SkipToActions } from '../match/SkipToActions.tsx';
import { ZoomControls } from '../board/ZoomControls.tsx';
import { ZoomButtons } from '../match/ZoomButtons.tsx';
import { useLandscape, useLayoutClass } from '../layout/useLayoutClass.ts';
import { SkinArtProvider, type SkinImageUrl } from '../skin/SkinArt.tsx';
import { CardPanel, GlobalBanner, withSpareDie, type DrawnCard } from '../match/CardPanel.tsx';
import { ClockBar } from '../match/ClockBar.tsx';
import { roleGain } from '../match/roleGain.ts';
import { historyJournal, olderBatches } from '../match/historyJournal.ts';
import { rematchVoters } from '../match/rematchVoters.ts';
import { journalLine, journalSeat, tradeGot } from '../match/journal.ts';
import { JournalList } from '../match/JournalList.tsx';
import { MatchStory } from '../match/MatchStory.tsx';
import { Results } from '../match/Results.tsx';
import { Banner, Button, ContextButton } from '../ui/index.ts';
import { ToastStack, useToastQueue } from '../ui/overlay/index.ts';
import { Tabs, tabId } from '../ui/nav/index.ts';
import { activeDebt, allLevelsMax, buildGroups, canBuildNow } from '../match/manage.ts';
import { onHintAction, requestHintAction } from '../match/hintAction.ts';
import { showBasket, showHoldings } from '../match/basketView.ts';
import { ManagePanel } from '../match/ManagePanel.tsx';
import { MatchSheet, placeOf, type SheetTabId } from '../match/MatchSheet.tsx';
import { useSlotQueue } from '../match/slotQueue.ts';
import { MatchDock, pressKey } from '../match/MatchDock.tsx';
import { CardSeen } from '../analytics/CardSeen.tsx';
import { analytics } from '../analytics/instance.ts';
import { cellTap, setScreen } from '../analytics/taps.ts';
import { MatchMenu } from '../match/MatchMenu.tsx';
import {
  useDecisionCloses,
  useDecisionCount,
  useMatchFrame,
  useSideGridSafeArea,
  useShowNewest,
} from '../match/useMatchFrame.ts';
import { TradePanel } from '../match/TradePanel.tsx';
import { PlayerPanel } from '../match/PlayerPanel.tsx';
import { TurnBanner } from '../match/TurnBanner.tsx';
import { NO_TURN_CUE, nextTurnCue, resyncTurnCue, thinks } from '../match/turnCue.ts';
import { useBoardHold, useBoardPlaying, useFinalePlayed } from '../match/boardHold.ts';
import { activeAuction } from '../match/auction.ts';
import { ThinkingBubble } from '../match/ThinkingBubble.tsx';
import { zapasBanner, zapasBySeat } from '../match/zapas.ts';
import {
  cardOptionLabel,
  doublesWarning,
  NO_DOUBLES,
  noticeText,
  raisedBySeat,
  rejectionText,
  threeDoublesText,
  type DoublesWatch,
  type Raised,
} from '../match/toasts.ts';
import {
  botPlaysForMe,
  goneOthers,
  leftSeatSet,
  newFriendSeats,
  newLeavers,
  newTakeovers,
  pauseWaitsFor,
  presenceBySeat,
} from '../match/presence.ts';
import type { RoomSession } from '../net/session.ts';
import { useMotionSettings } from '../motion/settings.ts';
import { audio } from '../audio/engine.ts';
import type { ReactionId } from '@rollisle/protocol';
import { canReact, reactionText } from '../reactions/reactions.ts';
import { ReactionPicker } from '../reactions/ReactionPicker.tsx';
import { useReactions } from '../reactions/useReactions.ts';
import { isFirstGame } from '../net/connection.ts';
import { copyText } from '../app/copyText.ts';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { siteOrigin } from '../app/siteOrigin.ts';
import { tabStorage } from '../app/storage.ts';
import { createCallLink, createRematchLink } from '../net/invite.ts';
import { callableSeats, rematchTogetherOpen } from '../match/callFriend.ts';
import { Situation } from '../match/Situation.tsx';
import {
  Announcer,
  announcement,
  announcementSeat,
  journalSay,
  tableSay,
  lineSay,
  type Say,
} from '../plan/announce.ts';
import { rentParts } from '../match/why.ts';
import { lostRoleText, moneyNote } from '../match/moneyNote.ts';
import { useTimerSay } from '../plan/useTimerSay.ts';
import { focusMainOnTurn, onMatchKey } from '../plan/matchKeys.ts';
import { shortcutsOn } from '../settings/shortcuts.ts';
import { useLeftHand } from '../settings/leftHand.ts';
import { JOURNAL_MAX, PlanLayer, type JournalLine } from '../plan/PlanLayer.tsx';
import { useWhy } from '../match/useWhy.ts';
import { usePeople } from '../match/usePeople.ts';
import { SeatColoursProvider, seatColours } from '../match/seatColours.ts';
import { SeatNamesProvider, seatNamer } from '../match/seatNames.ts';
import { SeatPortraitsProvider, type SeatPortraitId } from '../match/SeatPortrait.tsx';
import { PushAsk } from '../push/PushAsk.tsx';
import { BreakCard } from '../match/BreakCard.tsx';
import { useBreakReminder } from '../match/useBreakReminder.ts';
import { useWakeLock } from '../match/useWakeLock.ts';
import { useYourTurnNotice } from '../push/useYourTurnNotice.ts';
import { PersonActions, personName } from '../match/PersonActions.tsx';
import { skinCellName, skinCellShortName, skinGroupName } from '../match/buyCard.ts';
import { CellCard } from '../match/CellCard.tsx';
import { TurnWait } from '../match/TurnWait.tsx';
import { cellName, drawnCardText } from '../match/CardPanel.tsx';
import { createBoardSignal, createMoneyFeed } from '../match/moneyFeed.ts';
import { DecisionCard } from '../ui/hud/index.ts';
import { Icon } from '../ui/icon/index.ts';
import { botsCutOf, markJoined, markResultSeen } from '../net/lastResult.ts';
import type { DeviceRound } from '../device/deviceLink.ts';
import { PassCard } from '../match/PassCard.tsx';
import { ChallengeGoal, type ChallengeRun } from '../challenges/ChallengeGoal.tsx';
import { useGoalsBefore, type RewardsLoader } from '../match/rewards.ts';

export interface MatchScreenProps {
  readonly session: RoomSession;
  readonly feed: EventFeed;
  readonly send: (action: ClientIntent) => void;
  /** «Я тут» (#67): take the seat back from the substitute. */
  readonly onImBack: () => void;
  /** D209 (issue 106 decision 6): focus came into «План»; asks the room for personal ×2 timers. */
  readonly onA11yTempo?: () => void;
  readonly onLeave: () => void;
  /** «Реванш» on the results screen (#93 decision 4). */
  readonly onRematch?: () => void;
  /** З461: until when «Реванш» can be pressed (ms since the epoch); null = this client did not see the match end. */
  readonly rematchOpenUntil?: number | null;
  /** «Грати далі» closes the C14 card (D243). */
  readonly onPlayOn?: () => void;
  /** issue 101: send a quick phrase or emoji. */
  readonly onReact?: (id: ReactionId) => void;
  /** З930: the host lets friends of the players watch, or stops it. */
  readonly onWatch?: (allowed: boolean) => void;
  /** «Перша гра» results (#95 decision 7): «Зіграти з друзями». */
  readonly onFriends?: () => void;
  /** «Нова гра» after a bankruptcy in the first game. */
  readonly onNewGame?: () => void;
  /** «Нова гра» on the results of a solo match once its room has closed (round-5 audit ui-4 L7). */
  readonly onPlayAgain?: () => void;
  /** Round-3 audit u4 M2: the viewer's own nick for their own seat (null/absent = unknown). */
  readonly ownNick?: string | null;
  /** Spec §25 З950: the match is a challenge; its goal and end replace the place, the results and the rematch. */
  readonly challenge?: ChallengeRun;
  /** Spec §25 З980: the match runs on this device; the server knows nothing of it, so nothing is asked or told. */
  readonly device?: boolean;
  /** Spec §25 З1000: the people who pass this device round; null = the device is one player's. */
  readonly round?: DeviceRound | null;
}

const noAsks = () => () => undefined;
const noAsk = () => null;
/** How long a drawn event card stays up. */
const CARD_MS = 5000;
/** З980: a match on the device gives nothing, so nothing is asked of the server. */
const noRewards: RewardsLoader = () => Promise.resolve({ progress: null, goals: null });

export function MatchScreen({
  session,
  feed,
  send,
  onImBack,
  onA11yTempo,
  onLeave,
  onRematch,
  rematchOpenUntil = null,
  onPlayOn,
  onReact,
  onWatch,
  onFriends,
  onNewGame,
  onPlayAgain,
  ownNick,
  challenge,
  device = false,
  round = null,
}: MatchScreenProps) {
  const { t: catalogueT, locale } = useI18n();
  const [skin, setSkin] = useState<SkinManifest | null>(null);
  const layout = useLayoutClass();
  const landscape = useLandscape();
  /**
   * Card art and portraits of the pack for the DOM panels (#79 decision 1). Set with `skin` as soon as the manifest
   * verifies (C19, spec §25 З482, З630): the pictures of the board may still be loading.
   */
  const [skinImage, setSkinImage] = useState<SkinImageUrl | null>(null);
  // texts-v1 §9.1: `term.*` and `card.*` come from the room's pack (Штиль, Записки, «Улов дня»…) once it is loaded.
  const t = useMemo(
    () => withSkinTerms(catalogueT, skinTerms(skin, locale)),
    [catalogueT, skin, locale],
  );
  const reactions = useReactions(session);
  const people = usePeople(session);
  // Round-2 audit H7: seats by nick («Бот N» for a bot) in every line about a seat.
  const mySeat = session.welcome?.seat ?? null;
  const name = useMemo(
    () =>
      seatNamer(
        // З1000: the names given on this device; the match itself does not know them.
        round === null
          ? session.players
          : round.people.map((p) => ({ seat: p.seat, nick: p.name })),
        presenceBySeat(session.presence),
        t,
        mySeat !== null && ownNick != null ? { seat: mySeat, nick: ownNick } : null,
        session.seatSlots,
      ),
    [session.players, round, session.presence, t, mySeat, ownNick, session.seatSlots],
  );
  // Round-3 audit u1 M5: the role's portrait from the pack on every face of a seat (auction, cards, podium).
  const seatsNow = session.state?.seats;
  // Backlog C01 (spec §25 З570): the waiting room's colours, whatever the turn order made of the seats.
  const seatCount = seatsNow?.length ?? 0;
  const colourOf = useMemo(
    () => seatColours(seatCount, session.seatSlots),
    [seatCount, session.seatSlots],
  );
  const portraitId = useMemo<SeatPortraitId>(
    () => (seat) => {
      const role = seatsNow?.find((x) => x.seat === seat)?.role ?? null;
      return role === null ? undefined : skin?.roles[role]?.portrait;
    },
    [seatsNow, skin],
  );
  // #95: the room sends no first game flag; this tab remembers the match it created with the preset.
  const firstGame = isFirstGame(tabStorage(), session.matchId);
  useHintAnalytics(session, firstGame, challenge !== undefined || device);
  const why = useWhy(session, feed, firstGame);
  const ask = useSyncExternalStore(round?.onAsk ?? noAsks, round?.ask ?? noAsk);
  /** З1000: whose private cards are on the screen; another person gets them anew, nothing begun by the last one. */
  const owner = round === null ? 'own' : `seat-${String(mySeat)}`;
  /** Round 2 (u3 M2 / u5 H5): the match's news in the kit's stack, up to three at once, each entering. */
  const { toasts, push: pushToast, dismiss: dismissToast, clear: clearToasts } = useToastQueue();
  const [drawn, setDrawn] = useState<DrawnCard | null>(null);
  /** Translator for queue callbacks, which live longer than one render. */
  const text = useRef({ t, locale, name });
  text.current = { t, locale, name };
  const seatRef = useRef<number | null>(null);
  /** Group 3 M1: the seq of the newest event written to the journal (played live or taken from `history`). */
  const playedSeq = useRef<number | null>(null);
  /**
   * Scenario audit r2 group 3 M-1: the seq of the first state this screen got, until a `history` is written (its
   * events up to there were never played here); null before the first state and after that history.
   */
  const firstState = useRef<number | null>(null);
  const sawState = useRef(false);
  seatRef.current = session.welcome?.seat ?? null;
  /** Whom the journal calls «Ти»: nobody when several people read it (З1000). */
  const journalMe = (): number | null => (round === null ? seatRef.current : null);
  /** Bank bonus of «Торги на площі» paid to this seat, waiting for its AUCTION_CLOSED. */
  const bonus = useRef<number | null>(null);
  const config = session.welcome?.config ?? null;
  const state = session.state;
  /** Latest server state, read by queue callbacks. */
  const latest = useRef<State | null>(state);
  /** Clarity audit r3 M2: seats whose open offer from this viewer went at the most cash it could hold. */
  const maxedOffer = useRef<Set<number>>(new Set());
  /** Seats whose surrender was toasted; their following BANKRUPT is not toasted again. */
  const surrenderedSeats = useRef<Set<number>>(new Set());
  /** Clarity audit r4 M7 (D496): a trade draft is open; «Кинути» steps back to a secondary button meanwhile. */
  const [tradeDraft, setTradeDraft] = useState(false);
  latest.current = state;
  /** Clarity audit r4 M5 (D494): what each open debt owes this viewer, and what a bankruptcy paid of it. */
  const owedToMe = useRef<Map<number, number>>(new Map());
  const paidToMe = useRef<Map<number, number>>(new Map());

  /** issue 106: live announcements of UX v2 §7.2, paced by the announcer; a repeat gets a trailing space. */
  const [said, setSaid] = useState({ polite: '', assertive: '' });
  /** The match journal (spec §14): spoken lines, toasts and the other events as text, newest first. */
  const [journal, setJournal] = useState<readonly JournalLine[]>([]);
  // The journal marks a purchase the substitute bot made (scenario audit r1 group 2 H3).
  const presenceRef = useRef(presenceBySeat(session.presence));
  presenceRef.current = presenceBySeat(session.presence);
  const log = useCallback(
    (line: string, about: { seat?: number | null; round?: boolean } = {}): void => {
      setJournal((j) => [
        { id: (j[0]?.id ?? 0) + 1, text: line, ...about },
        ...j.slice(0, JOURNAL_MAX - 1),
      ]);
    },
    [],
  );
  /** A toast of the match itself (not a link or a share result): it goes into the journal too, each one. */
  const showToast = useCallback(
    (line: string): void => {
      pushToast(line);
      log(line);
    },
    [log, pushToast],
  );
  /** News of the viewer's own («Ти»). З1000: the journal is for everyone round the device, so it is only a toast then. */
  const showOwn = round === null ? showToast : pushToast;
  // Scenario audit r2 group 4 M-2: a friend request from someone at this table is told once per person, in the match
  // (by user, so a person who takes a seat over later is still told).
  const toldIncoming = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const { seat, userId } of people.incomingSeats) {
      if (toldIncoming.current.has(userId)) continue;
      toldIncoming.current.add(userId);
      showToast(text.current.t('ui.people.wantsFriend', { nick: name(seat) }));
    }
  }, [people.incomingSeats, name, showToast]);
  /** Spec 121 decision 7 (13–17 only): a toast after 90 min of play, then a card on the next results. */
  const rest = useBreakReminder(() => showToast(text.current.t('ui.break.text')));
  const announcer = useRef<Announcer | null>(null);
  announcer.current ??= new Announcer({
    now: () => performance.now(),
    schedule: (fn, ms) => void window.setTimeout(fn, ms),
    speak: (level, line, seat, journal) => {
      setSaid((s) => ({ ...s, [level]: s[level] === line ? `${line}\u00a0` : line }));
      if (journal !== null) log(journal ?? line, { seat: seat ?? null });
    },
  });
  useTimerSay(session, t, (say) => announcer.current?.push(say));
  // Issue 106 decisions 3, 5: Enter = main action off a control, B «Будувати», T «Обмін».
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void =>
      void onMatchKey(e, document, { shortcuts: shortcutsOn() });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const motion = useMotionSettings();
  // Redesign G1: the board's money as it plays, for the HUD's cash counters.
  const [moneyFeed] = useState(createMoneyFeed);
  // Re-audit r3 i3 M1: the board's events are still to play; its outlines, dust and coins after them do not hold cards.
  const [boardEvents] = useState(createBoardSignal);
  // Round 2 fix C1: decisions, the turn's buttons, the fair's sheet, the HUD and the results show what the board has
  // played.
  const hold = useBoardHold(state, boardEvents, motion.mode);
  const shownState = hold.shown;
  // Re-audit r4 i3 M1: the results come after the finale on the winner, not 0.36 s into it; r5 i3 M2: counted from
  // the board settling, when the finale really starts.
  const eventsPlaying = useBoardPlaying(boardEvents);
  const finalePlayed = useFinalePlayed(
    shownState?.status === 'finished',
    !eventsPlaying,
    motion.mode,
  );
  // Retention audit H3: the hub tells once about a match this device joined and whose results it never showed.
  const resultsShown = state?.status === 'finished' && finalePlayed;
  // Scenario audit r2 G6-M1: the goals before the meta worker counts this match, for the results' moved goal.
  const goalsBefore = useGoalsBefore(
    session.matchId,
    state?.status === 'playing' &&
      (session.welcome?.seat ?? null) !== null &&
      challenge === undefined &&
      !device,
  );
  const isChallenge = challenge !== undefined;
  useEffect(() => {
    // A challenge (З950) or a match on the device (З980) has no result on the server to tell about later.
    if (session.matchId === '' || isChallenge || device) return;
    if (resultsShown) markResultSeen(session.matchId);
    else markJoined(session.matchId);
  }, [session.matchId, resultsShown, isChallenge, device]);
  // Retention audit r3 L7 (З443): a match with no other person may have had its XP cut as the day's 4th bots-only one.
  const botsOnly = (session.presence?.seats ?? []).filter((p) => p.control !== 'bot').length === 1;
  const matchId = session.matchId;
  const xpCut = useMemo(
    () => (botsOnly && matchId !== '' ? () => botsCutOf(matchId) : undefined),
    [botsOnly, matchId],
  );
  const shownSession = useMemo(
    () => (hold.stale ? { ...session, state: shownState } : session),
    [hold.stale, session, shownState],
  );
  /**
   * Re-audit r3 u3 M1: the HUD shows the held state, but each seat's cash stays live: its counter already follows the
   * board's coins (redesign G1) and settles on the cash it has when the board stops.
   */
  const hudState = useMemo(() => {
    if (!hold.stale || shownState === null || state === null) return shownState;
    const cash = new Map(state.seats.map((x) => [x.seat, x.cash]));
    return {
      ...shownState,
      seats: shownState.seats.map((x) => ({ ...x, cash: cash.get(x.seat) ?? x.cash })),
    };
  }, [hold.stale, shownState, state]);
  // F8: at «Твій хід» focus goes to the main action only from the page body or the action bar.
  const myTurn =
    shownState?.status === 'playing' &&
    shownState.turn !== null &&
    shownState.turn.seat === (session.welcome?.seat ?? null);
  const shownSeq = useRef<number | null>(null);
  shownSeq.current = shownState?.seq ?? null;
  const finished = state?.status === 'finished';
  useEffect(() => setScreen(finished ? 'results' : 'match'), [finished]);
  // З501: the screen stays on while the match runs, the role pick included; a solo match paused with nobody at it may sleep.
  useWakeLock(state !== null && !finished && !session.soloPaused);
  useEffect(() => {
    if (!myTurn) return;
    // Scenario audit r3 group 7 L-1: the main button can come a moment after the turn (the board still plays the last
    // move); a few more tries for up to 3 s, each only while focus is free (focusMainOnTurn), and only until the first
    // step of the turn: later the main button may be «Купити», which focus never takes by itself.
    const startSeq = shownSeq.current;
    let tries = 0;
    let id = 0;
    const attempt = (): void => {
      if (shownSeq.current !== startSeq) return;
      if (focusMainOnTurn(document) || ++tries > 30) return;
      id = window.setTimeout(attempt, 100);
    };
    id = window.setTimeout(attempt, 0);
    return () => window.clearTimeout(id);
  }, [myTurn]);
  useYourTurnNotice(myTurn, t('ui.a11y.say.yourTurnFree'));
  // Sound audit r2 M1 (D396): a hidden tab stops the board, so the bell of the played turn would wait for the tab to
  // come back. The own turn in the server's state rings it at once; the banner then shows without a second bell.
  const ownTurnId =
    state?.status === 'playing' &&
    state.turn !== null &&
    state.turn.seat === (session.welcome?.seat ?? null)
      ? state.turn.turnId
      : null;
  /** Own turns (turnId) whose bell rang in a hidden tab, and the own turn the board played last. */
  const heardHidden = useRef(new Set<number>());
  const playedOwnTurn = useRef<number | null>(null);
  useEffect(() => {
    if (ownTurnId === null || document.visibilityState !== 'hidden') return;
    heardHidden.current.add(ownTurnId);
    audio().play('sfx.island.turn');
  }, [ownTurnId]);
  const takeHeardHidden = useCallback((): boolean => {
    const played = playedOwnTurn.current;
    if (played === null) return false;
    const heard = heardHidden.current.has(played);
    for (const id of heardHidden.current) if (id <= played) heardHidden.current.delete(id);
    return heard;
  }, []);
  /** The roll a move belongs to, so «Гліб: 4 і 3, клітинка: 12» is one message. */
  const rolled = useRef<readonly [number, number] | null>(null);
  const timersRef = useRef(session.timers);
  timersRef.current = session.timers;
  const skinRef = useRef(skin);
  skinRef.current = skin;
  useEffect(() => {
    audio().setMode(motion.mode);
  }, [motion.mode]);
  const previous = useRef<GameEvent | null>(null);
  const [turnCue, setTurnCue] = useState(NO_TURN_CUE);
  const playedRound = useRef<number | null>(null);
  /** The extra round of an extended last round (D162), from its LAST_ROUND event; null when it was not extended. */
  const extraRoundFrom = useRef<number | null>(null);
  /**
   * Re-audit r3 u3 M1: «Гліб: 4 і 3, клітинка: 12» is said (and written in the journal) when the token lands, not when
   * it sets off: at the next played event or when the board has played them all (a skip plays the rest at once).
   */
  /** Clarity audit r1 H1: each seat's last landing cell, for the rent and tax toasts. */
  const landed = useRef(new Map<number, number>());
  const doubles = useRef<DoublesWatch>(NO_DOUBLES);
  const pendingMove = useRef<{ say: Say | null; seat: number | undefined } | null>(null);
  const sayMove = (): void => {
    const move = pendingMove.current;
    if (move === null) return;
    pendingMove.current = null;
    announcer.current?.push(move.say, move.seat);
  };
  /** The journal line of an event (spec §14), or null for one the journal leaves out. */
  const journalOf = (e: GameEvent, threeDoubles: boolean): string | null =>
    journalLine(e, {
      threeDoubles,
      tradeGot: (seat, from) => tradeGot(latest.current, seat, from),
      substitute: (seat) => presenceRef.current.get(seat)?.control === 'substitute',
      surrendered: (seat) => surrenderedSeats.current.has(seat),
      name: text.current.name,
      t: text.current.t,
      locale: text.current.locale,
      cellName: (cell) =>
        skinCellName(skinRef.current, cell, text.current.locale) ?? cellName(text.current.t, cell),
    });
  /**
   * UI re-audit r9 M2 (З426): the queue fell behind (a hidden tab) and dropped events without playing them; their
   * lines still go into the journal, in order, the same lines a reload writes (`historyJournal`: the spoken line and
   * the event's own), without sound, toasts or announcements.
   */
  const journalDropped = (dropped: readonly DroppedEvent[]): void => {
    // A move said before the jump goes in first: it happened before the dropped events.
    sayMove();
    previous.current = null;
    // The doubles count belongs to a turn the jump skipped.
    doubles.current = NO_DOUBLES;
    if (dropped.length === 0) return;
    const batches: { seq: number; events: GameEvent[] }[] = [];
    for (const { seq, event: e } of dropped) {
      const last = batches.at(-1);
      if (last?.seq === seq) last.events.push(e);
      else batches.push({ seq, events: [e] });
      if (e.type === 'SURRENDERED') surrenderedSeats.current.add(e.payload.seat);
    }
    playedSeq.current = Math.max(playedSeq.current ?? 0, batches.at(-1)?.seq ?? 0);
    const { t: tr, locale: loc, name: nm } = text.current;
    const lines = historyJournal(
      batches,
      {
        me: journalMe(),
        t: tr,
        locale: loc,
        name: nm,
        cellName: (cell) => skinCellName(skinRef.current, cell, loc) ?? cellName(tr, cell),
        tradeGot: (seat, from) => tradeGot(latest.current, seat, from),
        substitute: (seat) => presenceRef.current.get(seat)?.control === 'substitute',
      },
      JOURNAL_MAX,
    );
    if (lines.length === 0) return;
    setJournal((j) => {
      const all = [...lines, ...j].slice(0, JOURNAL_MAX);
      const top = j.reduce((m, l) => Math.max(m, l.id), 0);
      return all.map((l, k) => ({ ...l, id: top + all.length - k }));
    });
  };
  /** З1000: each person round the device reads it when they have it, not only the one who had it at the deal. */
  const tellLostRole = (): void => {
    const seat = seatRef.current;
    if (seat === null || dealtRoles.current === null) return;
    const picked = myPicks.current.get(seat) ?? null;
    myPicks.current.delete(seat);
    const lost = lostRoleText(text.current.t, dealtRoles.current, seat, picked, text.current.name);
    if (lost !== null) showOwn(lost);
  };
  /** The screen's side of a played event (toasts, journal, announcements, cards); the board moves in `useBoardEvents`. */
  const onEvent = ({ seq, event: e }: PlayedEvent): void => {
    playedSeq.current = Math.max(playedSeq.current ?? 0, seq);
    sayMove();
    // UI redesign G2: «Твій хід» and «думає…» follow the turn as the board plays it.
    if (e.type === 'TURN_STARTED' && e.payload.seat === seatRef.current)
      playedOwnTurn.current = e.payload.turnId;
    setTurnCue((cue) => nextTurnCue(cue, e, seatRef.current));
    const three = threeDoublesText(
      text.current.t,
      previous.current,
      e,
      seatRef.current,
      text.current.name,
    );
    if (three !== null) showOwn(three);
    // Clarity audit r1 M4: the second double warns before the third.
    const twice = doublesWarning(text.current.t, doubles.current, e, seatRef.current);
    doubles.current = twice.watch;
    if (twice.text !== null) showOwn(twice.text);
    // D9: a toast each time the viewer's own role earns it something.
    const earned =
      latest.current === null || config === null ? null : roleGain(e, latest.current, config);
    if (earned !== null && earned.seat === seatRef.current) {
      const { t: tr, locale: loc } = text.current;
      showOwn(
        tr('ui.role.gain', {
          'role.name': tr(`role.${earned.role}.name`),
          amount: formatAmount(loc, earned.amount),
        }),
      );
    }
    previous.current = e;
    // D162: the last round may run one more full round; the banner says so once that round starts.
    if (e.type === 'ROUND_STARTED') playedRound.current = e.payload.round;
    if (e.type === 'LAST_ROUND') {
      const called = playedRound.current ?? latest.current?.round ?? e.payload.endsAfterRound;
      extraRoundFrom.current = e.payload.endsAfterRound > called ? e.payload.endsAfterRound : null;
    }
    if (e.type === 'DICE_ROLLED') rolled.current = e.payload.dice;
    const me = seatRef.current;
    const step = timersRef.current?.deadlines.find(
      (d) => d.seat !== null && d.seat === me && d.auto !== true,
    );
    const sayFor = (viewer: number | null): Say | null =>
      journalSay(
        e,
        announcement(e, {
          me: viewer,
          t: text.current.t,
          locale: text.current.locale,
          cellName: (cell) =>
            skinCellName(skinRef.current, cell, text.current.locale) ??
            cellName(text.current.t, cell),
          dice: rolled.current,
          name: text.current.name,
          stepSec: step === undefined ? null : Math.round(step.msLeft / 1000),
        }),
        text.current.t,
        viewer,
      );
    const say = round === null ? sayFor(me) : tableSay(sayFor(me), sayFor(null));
    if (e.type === 'MOVED') pendingMove.current = { say, seat: announcementSeat(e) };
    else announcer.current?.push(say, announcementSeat(e));
    const line = journalOf(e, three !== null);
    if (line !== null) log(line, { seat: journalSeat(e), round: e.type === 'ROUND_STARTED' });
    const own =
      e.type === 'CARD_DRAWN' && (e.payload as Record<string, unknown>)['seat'] === seatRef.current
        ? drawnCardText(text.current.t, (e.payload as Record<string, unknown>)['card'])
        : null;
    announcer.current?.push(lineSay(e, line, own), journalSeat(e) ?? undefined);
    // Scenario audit r1 group 2 M5: a player outside the trade saw nothing on screen. Clarity audit r4 L3 (З430): nor
    // did the one who accepted; the proposer has their own toast below.
    if (line !== null && e.type === 'TRADE_ACCEPTED' && seatRef.current !== e.payload.from) {
      // The line is already in the journal: only the toast.
      pushToast(line);
    }
    // Clarity audit r3 M1: the proposer's draft just closed; say that the other side agreed and what is now theirs.
    if (e.type === 'TRADE_ACCEPTED' && seatRef.current === e.payload.from) {
      const got = tradeGot(latest.current, e.payload.from, e.payload.to);
      const nick = text.current.name(e.payload.to);
      pushToast(
        got.length === 0
          ? text.current.t('ui.trade.agreed', { nick })
          : text.current.t('ui.trade.agreedGot', {
              nick,
              what: got
                .map(
                  (cell) =>
                    `«${skinCellName(skinRef.current, cell, text.current.locale) ?? cellName(text.current.t, cell)}»`,
                )
                .join(', '),
            }),
      );
    }
    if (e.type === 'MOVED') landed.current.set(e.payload.seat, e.payload.to);
    // Clarity audit r1 H1: the viewer's cash moved for a tax, a round event or rent; the toast says why.
    const paid = moneyNote(e, {
      me: seatRef.current,
      t: text.current.t,
      locale: text.current.locale,
      name: text.current.name,
      cellName: (cell) =>
        skinCellName(skinRef.current, cell, text.current.locale) ?? cellName(text.current.t, cell),
      at: (seat) => landed.current.get(seat) ?? null,
      rentWhy: (cell) =>
        latest.current === null || config === null ? [] : rentParts(latest.current, config, cell),
    });
    if (paid !== null) showOwn(paid);
    if (e.type === 'ROLES_RESOLVED') {
      dealtRoles.current = e.payload.roles;
      tellLostRole();
    }
    if (e.type === 'MOVED' || e.type === 'TURN_STARTED') rolled.current = null;
    if (e.type === 'MOVED') {
      // #13 (D141): the move right after the card is its spare die; the card's line shows it.
      const { seat: mover, steps } = e.payload;
      if (config !== null) setDrawn((d) => withSpareDie(d, seq, mover, steps, config));
    } else if (e.type === 'CARD_DRAWN' || e.type === 'GLOBAL_DRAWN') {
      setDrawn({
        seq,
        card: e.payload.card,
        seat: e.type === 'CARD_DRAWN' ? e.payload.seat : null,
        round: latest.current?.round ?? 1,
      });
    } else if (e.type === 'MONEY' && e.payload.cause === 'auctionBonus') {
      // «Торги на площі»: the bank bonus to the seller comes just before AUCTION_CLOSED.
      bonus.current = e.payload.to === seatRef.current ? e.payload.amount : null;
    } else if (e.type === 'SURRENDERED') {
      // The own seat too: the journal then drops the BANKRUPT line that ends a surrender (scenarios r4 group 2 L-2).
      surrenderedSeats.current.add(e.payload.seat);
      // Scenario audit r2 group 2 M-2: on a phone the journal is closed, so the others are told here too. The line
      // is already in the journal: only the toast.
      if (e.payload.seat !== seatRef.current)
        pushToast(
          text.current.t('ui.log.surrendered', { nick: text.current.name(e.payload.seat) }),
        );
    } else if (
      e.type === 'BANKRUPT' &&
      e.payload.seat !== seatRef.current &&
      // A surrender ends in its own BANKRUPT (engine forfeit → bankrupt): «Здача» was already said.
      !surrenderedSeats.current.has(e.payload.seat)
    ) {
      // Scenario audit r3 group 2 M-1 (D480): like a surrender, the others learn who went bankrupt before the auctions
      // of that property start. The line is already in the journal: only the toast.
      const nick = text.current.name(e.payload.seat);
      const owed = owedToMe.current.get(e.payload.seat);
      const got = paidToMe.current.get(e.payload.seat) ?? 0;
      owedToMe.current.delete(e.payload.seat);
      paidToMe.current.delete(e.payload.seat);
      // Clarity audit r4 M5 (D494): the creditor reads how much of the debt came and where the rest may come from.
      const line =
        e.payload.creditor === seatRef.current
          ? bankruptLine(
              owed,
              got,
              latest.current?.interrupts.some(
                (x) => x.kind === 'liquidation' && x.debtor === e.payload.seat,
              ) === true,
            )
          : bankruptLine(undefined, 0, false);
      pushToast(
        text.current.t(line.text, {
          nick,
          got: formatAmount(text.current.locale, got),
          owed: formatAmount(text.current.locale, owed ?? 0),
        }),
      );
      if (line.rest !== null) pushToast(text.current.t(line.rest));
    } else if (e.type === 'DEBT_OPENED') {
      if (e.payload.creditor === seatRef.current && seatRef.current !== null)
        owedToMe.current.set(e.payload.debtor, e.payload.amount);
      else owedToMe.current.delete(e.payload.debtor);
    } else if (e.type === 'DEBT_SETTLED') {
      owedToMe.current.delete(e.payload.debtor);
      paidToMe.current.delete(e.payload.debtor);
    } else if (
      e.type === 'MONEY' &&
      e.payload.cause === 'bankruptcy' &&
      e.payload.to === seatRef.current &&
      e.payload.from !== null
    ) {
      paidToMe.current.set(
        e.payload.from,
        (paidToMe.current.get(e.payload.from) ?? 0) + e.payload.amount,
      );
    } else if (e.type === 'TRADE_REJECTED' && e.payload.from === seatRef.current) {
      // Clarity audit r3 M2: after the most one may offer, «можна запропонувати більше» cannot be done.
      const maxed = maxedOffer.current.has(e.payload.to);
      maxedOffer.current.delete(e.payload.to);
      showOwn(
        text.current.t(maxed ? 'ui.trade.rejectedMax' : 'ui.trade.rejected', {
          nick: text.current.name(e.payload.to),
        }),
      );
    } else if (e.type === 'TRADE_EXPIRED' && e.payload.from === seatRef.current) {
      showOwn(text.current.t('ui.toast.timeout.offer', { nick: text.current.name(e.payload.to) }));
    } else if (e.type === 'AUCTION_CLOSED') {
      const { t: tr, locale: loc } = text.current;
      const { winner, amount } = e.payload;
      const sellerBonus = bonus.current;
      bonus.current = null;
      // З1000: one line for everyone round the device, by name; the seller's bonus is said to them alone.
      const you = journalMe();
      if (round !== null && winner !== null && sellerBonus !== null)
        pushToast(
          tr('ui.auction.soldBonus', {
            amount: formatAmount(loc, amount),
            bonus: formatAmount(loc, sellerBonus),
          }),
        );
      showToast(
        winner === null
          ? tr('ui.auction.unsold')
          : round === null && sellerBonus !== null
            ? tr('ui.auction.soldBonus', {
                amount: formatAmount(loc, amount),
                bonus: formatAmount(loc, sellerBonus),
              })
            : // Clarity audit r2 match M2: the winner reads «Ти», not their own nick.
              winner === you
              ? tr('ui.auction.soldYou', { amount: formatAmount(loc, amount) })
              : tr('ui.auction.sold', {
                  nick: text.current.name(winner),
                  amount: formatAmount(loc, amount),
                }),
      );
    }
  };
  // Scenario audit r1 group 3 M1: after a reload, a drop or a server restart the journal gets the room's last events
  // (`history`): all of them on an empty journal, only those after the last one played here on a kept journal (a
  // rejoin with the screen still up). Only the journal: they are not played, said or toasted again.
  const history = session.history;
  // Network audit r2 N11: a rejoin after a restart can bring the match back to an earlier seq (D167) with the screen
  // still up; the events from there on are played again, so their lines are written again too.
  const stateSeq = session.state?.seq ?? null;
  useEffect(() => {
    if (stateSeq !== null && !sawState.current) {
      sawState.current = true;
      firstState.current = stateSeq;
    }
    if (stateSeq !== null && playedSeq.current !== null && stateSeq < playedSeq.current)
      playedSeq.current = stateSeq;
  }, [stateSeq]);
  useEffect(() => {
    // The lines name cells by the skin: wait for it (the effect runs again when it comes).
    if (history === null || skin === null) return;
    const { t: tr, locale: loc, name: nm } = text.current;
    const c = {
      me: round === null ? seatRef.current : null,
      t: tr,
      locale: loc,
      name: nm,
      cellName: (cell: number) => skinCellName(skin, cell, loc) ?? cellName(tr, cell),
    };
    const after = playedSeq.current;
    // Scenario audit r2 group 3 M-1: a live event played before the skin came does not mean the history is shown;
    // what this screen never played goes under its lines.
    const older = olderBatches(history.batches, firstState.current, after);
    firstState.current = null;
    // The events up to the history's seq are written now; a later reconnect adds only newer ones.
    playedSeq.current = Math.max(after ?? 0, history.seq);
    setJournal((j) => {
      const newer = historyJournal(history.batches, c, JOURNAL_MAX, after);
      const under = historyJournal(older, c, JOURNAL_MAX);
      if (newer.length + under.length === 0) return j;
      // Ids count down from the top, so the next live line (the top id + 1) never repeats one.
      const top = j.reduce((m, l) => Math.max(m, l.id), 0);
      // Nothing played here yet: the lines written meanwhile (toasts) are newer than the whole history.
      const all = (after === null ? [...j, ...newer] : [...newer, ...j, ...under]).slice(
        0,
        JOURNAL_MAX,
      );
      return all.map((l, k) => ({ ...l, id: top + all.length - k }));
    });
  }, [history, skin, round]);
  // З1000: the device in other hands is the same match going on, not a full state after a gap: the board plays on.
  const lastWelcome = useRef(session.welcome);
  const fullState = useRef(session.welcome);
  if (lastWelcome.current !== session.welcome) {
    const handed =
      round !== null &&
      lastWelcome.current !== null &&
      lastWelcome.current.seat !== session.welcome?.seat;
    lastWelcome.current = session.welcome;
    if (!handed) fullState.current = session.welcome;
  }
  const {
    board,
    view,
    onReady,
    onScale,
    onResize,
    onBoardTap,
    onBoardHover,
    onBoardLeave,
    boardWrap,
    debug,
    picked,
    pickCell,
    previewCell,
    closePicked,
    hoverTip,
    hideTip,
    zoomBoard,
    centreBoard,
    zoomedIn,
    wakeMotion,
    tokenOnPage,
    setSafeArea,
    setHighlights,
  } = useBoardEvents({
    config,
    state,
    feed,
    welcome: fullState.current,
    layout,
    motion,
    sea: hasSea(session.roomSkin),
    seatRef,
    latest,
    onEvent,
    onResync: (dropped) => {
      journalDropped(dropped);
      // Sound audit r2 M1 (D396): dropped events held the turn; the banner after a jump is for the state's turn.
      const turn = latest.current?.status === 'playing' ? latest.current.turn : null;
      if (turn !== null && turn !== undefined && turn.seat === seatRef.current)
        playedOwnTurn.current = turn.turnId;
      setTurnCue((cue) =>
        resyncTurnCue(
          cue,
          latest.current?.status === 'playing' ? (latest.current.turn?.seat ?? null) : null,
          seatRef.current,
        ),
      );
    },
    diceLabel: ([a, b]) =>
      text.current.t(a === b ? 'ui.dice.double' : 'ui.dice.sum', {
        a: String(a),
        b: String(b),
        sum: String(a + b),
      }),
    globalBadge: (cardId) => skinCardBadge(skin, cardId, locale),
    // Redesign G1: coins paid to a seat fly into its cash in the HUD; the counter keeps the board's moment.
    coinTarget: cashCentre,
    onCoinsLanded: (seat, amount) => moneyFeed.landed(seat, amount),
    onCoinsPaid: (seat, amount) => moneyFeed.paid(seat, amount),
    onBusy: (busy) => moneyFeed.busy(busy),
    onEvents: (playing) => {
      // Re-audit r3 u3 M1: the last move's line once its token has landed (nothing played after it).
      if (!playing) sayMove();
      boardEvents.busy(playing);
    },
  });
  // З1000: a new person has the device: their turn cue and camera, and none of what the last one had open.
  useEffect(() => {
    if (round === null) return;
    setSheetTab(null);
    setReactionsOpen(false);
    setDebtFront(false);
    setBuilding(false);
    setBasketOpen(false);
    setPanelTab('turn');
    pickedRole.current = false;
    bonus.current = null;
    maxedOffer.current.clear();
    owedToMe.current.clear();
    paidToMe.current.clear();
    if (mySeat === null) return;
    const s = latest.current;
    const turn = s?.status === 'playing' ? (s.turn?.seat ?? null) : null;
    setTurnCue((cue) => resyncTurnCue(cue, turn, mySeat));
    tellLostRole();
    if (turn === mySeat) view?.releaseManualCamera();
    // What the toasts say to this person is not for the next one.
    return clearToasts;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per person: a board that starts later has its own full state
  }, [round, mySeat, clearToasts]);
  // Cell names along the shore: the pack's short names in the viewer's language.
  useEffect(() => {
    if (view === null || config === null) return;
    view.setNames(
      config.board.map((_, i) => skinCellShortName(skin, i, locale) ?? ''),
      // Re-audit r3 i1 M1: «Назви» on a phone's overview show the groups' names.
      config.board.map((def) =>
        def.kind === 'property' ? (skinGroupName(skin, def.group, locale) ?? '') : '',
      ),
    );
  }, [view, config, skin, locale]);
  useEffect(() => {
    view?.setColours(
      new Map(Array.from({ length: seatCount }, (_, seat) => [playerOfSeat(seat), colourOf(seat)])),
    );
  }, [view, seatCount, colourOf]);
  // Issue 112: pawn colours and dice materials the seats wear.
  const looks = useMemo(
    () =>
      boardLooks(
        appearanceMap(session.appearance, 'seat'),
        playerOfSeat,
        (t) => colors[t] !== undefined,
      ),
    [session.appearance],
  );
  useEffect(() => view?.setLooks(looks), [view, looks]);
  // Issues 117/119: the pack of the room's skin, the Ukrainian one where this client has none for it.
  const skinUrl = packUrl(session.roomSkin);
  // Network audit r6 M1: a pack that failed to load (no network at the start) is asked for again.
  const [skinAttempt, setSkinAttempt] = useState(0);
  // A new pack (or a new board) has its own retries.
  useEffect(() => setSkinAttempt(0), [view, skinUrl]);
  // Only another field takes the names away: a pack asked for again after a failed picture keeps them.
  useEffect(() => () => setSkin(null), [skinUrl]);
  // З630: the board takes a second to start on a weak phone; the cards beside it speak the room's field meanwhile.
  useEffect(() => {
    const source = skinSource(skinUrl, __SKIN_DEV_KEY__, import.meta.env.VITE_SKINS_URL);
    if (view !== null || source === null) return;
    let cancelled = false;
    void loadManifest({ ...source, allowDraft: import.meta.env.DEV }).then(
      (manifest) => {
        if (!cancelled && manifest !== null) setSkin(manifest);
      },
      // `loadSkin` below asks again and reports.
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [view, skinUrl]);
  // Before the effect that attaches the pack: on a board with its pictures this does nothing.
  useEffect(() => {
    if (view !== null && skin !== null) view.showColours(skin);
  }, [view, skin]);
  // #79: the diorama layer from a verified skin pack (skin/source.ts: the dev server's own, or a published one).
  useEffect(() => {
    const source = skinSource(skinUrl, __SKIN_DEV_KEY__, import.meta.env.VITE_SKINS_URL);
    if (view === null || source === null) return;
    let cancelled = false;
    let unload: (() => void) | null = null;
    let stopRetry: (() => void) | null = null;
    let attached = false;
    void loadSkin({
      ...source,
      allowDraft: import.meta.env.DEV,
      onManifest: (early) => {
        if (cancelled) return;
        // The portraits start loading now, beside the board's atlases.
        for (const role of Object.values(early.manifest.roles)) void early.imageUrl(role.portrait);
        // З630: the names, texts and colours of the room's own field at once, not the default field's until the
        // pictures come. They stay if the pictures never do.
        setSkin(early.manifest);
        setSkinImage(() => early.imageUrl);
      },
    })
      .then(async (skin) => {
        if (skin === null) return;
        unload = skin.unload;
        if (cancelled) {
          skin.unload();
          return;
        }
        view.attachSkin(skin.manifest, skin.texture);
        attached = true;
        await skin.rest;
        if (!cancelled) view.refreshSkinTextures();
      })
      .catch((e: unknown) => {
        console.error('skin failed to load', e);
        // Only a pack that never reached the board: one already on it stays as it is.
        if (!cancelled && !attached)
          stopRetry = retrySkinLoad(skinAttempt, () => setSkinAttempt((n) => n + 1));
      });
    return () => {
      cancelled = true;
      stopRetry?.();
      unload?.();
      setSkinImage(null);
    };
  }, [view, skinUrl, skinAttempt]);

  // A drawn card stays ≥ 5 s (ux-spec-v2 §6.6, D16).
  useEffect(() => {
    if (drawn === null) return;
    const id = window.setTimeout(() => setDrawn(null), CARD_MS);
    return () => window.clearTimeout(id);
  }, [drawn]);
  // Re-audit r6 i3 M2: «…або до наступної дії» (D16): the viewer's roll takes down a card someone else drew (or the
  // island's), so their own dice and move do not play under it. A card they drew themselves keeps its 5 s.
  const sendFromBar = useCallback(
    (action: ClientIntent): void => {
      if (action.type === 'ROLL')
        setDrawn((d) => (d !== null && d.seat !== seatRef.current ? null : d));
      send(action);
    },
    [send, seatRef],
  );

  // §4.12 and §4.14 toasts (issue 174). What a notice needs from before it: whether this seat picked a role, and the
  // option the room chose on a card timeout (the step's CARD_RESOLVED arrives just before the notice).
  const pickedRole = useRef(false);
  /**
   * Scenario audit r1 group 5 H1: the role this seat picked, to say who took it when the room gave another; by seat,
   * as one device can hold several people's (З1000).
   */
  const myPicks = useRef(new Map<number, string>());
  const dealtRoles = useRef<readonly (string | null)[] | null>(null);
  if (state?.status === 'rolePick' && seatRef.current !== null) {
    const pick = state.rolePick?.picks[seatRef.current as 0 | 1 | 2 | 3 | 4];
    pickedRole.current = pick !== undefined && pick !== null;
    if (pick === undefined || pick === null) myPicks.current.delete(seatRef.current);
    else myPicks.current.set(seatRef.current, pick);
  }
  /** The last few card choices, by seq and seat: another seat's choice in a later batch never hides this one (З445). */
  const chosen = useRef<
    readonly { readonly seq: number; readonly seat: number; readonly label: string }[]
  >([]);
  // Scenario audit r1 group 2 H3: what a buy timeout bought (D249), so its toast says so instead of «на аукціоні».
  const bought = useRef<{
    readonly seq: number;
    readonly cell: number;
    readonly price: number;
  } | null>(null);
  /** З462: what each seat sold and pledged in the newest batch, so the debt timeout's toast can say what it cost. */
  const raised = useRef<{ readonly seq: number; readonly bySeat: ReadonlyMap<number, Raised> }>({
    seq: -1,
    bySeat: new Map(),
  });
  useEffect(() => {
    if (config === null) return;
    return feed((seq, events) => {
      const sums = raisedBySeat(events);
      if (sums.size > 0) raised.current = { seq, bySeat: sums };
      for (const e of events) {
        const p = e.payload;
        if (e.type === 'PROPERTY_BOUGHT' && p !== undefined) {
          const cell = p['cell'];
          const price = p['price'];
          if (typeof cell === 'number' && typeof price === 'number')
            bought.current = { seq, cell, price };
          continue;
        }
        // Every seat's choice: the card timeout toast names it for the others too (З445).
        if (e.type !== 'CARD_RESOLVED' || p === undefined) continue;
        const option = p['option'];
        const card = p['card'];
        if ((option !== 0 && option !== 1) || typeof card !== 'string') continue;
        const { t: tr, locale: loc } = text.current;
        const round = latest.current?.round ?? 1;
        const label = cardOptionLabel(tr, loc, config, round, card, option, skinRef.current);
        const seat = p['seat'];
        if (label !== null && typeof seat === 'number')
          chosen.current = [...chosen.current.slice(-7), { seq, seat, label }];
      }
    });
  }, [config, feed]);
  // Only messages that come while this screen is up: one held from before (the lobby) is not shown again.
  const seenNotice = useRef(session.lastNotice);
  useEffect(() => {
    const n = session.lastNotice;
    if (n === null || n === seenNotice.current || state === null) return;
    seenNotice.current = n;
    // An auction closed by time always ends in AUCTION_CLOSED, whose «Продано…» / «Ставок немає…» toast says more;
    // showing «Аукціон закрито» as well would race it and could hide the result.
    if (n.notice.kind === 'timeout' && n.notice.scope === 'auction') return;
    const timedOut = n.notice.kind === 'timeout' ? n.notice.seat : null;
    const option =
      chosen.current.find((c) => c.seq === n.seq && c.seat === timedOut)?.label ?? null;
    const purchase = bought.current?.seq === n.seq ? bought.current : null;
    const line = noticeText(text.current.t, n.notice, {
      me: seatRef.current,
      state,
      pickedRole: pickedRole.current,
      cardOption: option,
      bought: purchase,
      raised:
        raised.current.seq === n.seq && timedOut !== null
          ? (raised.current.bySeat.get(timedOut) ?? null)
          : null,
      skin: skinRef.current,
      locale: text.current.locale,
      name: text.current.name,
    });
    if (line !== null) showToast(line);
    // Scenario audit r2 group 2 L-6: the others see that the game rolled for a seat whose time ran out, not a turn
    // like any other.
    const { notice } = n;
    if (
      notice.kind === 'timeout' &&
      notice.scope === 'roll' &&
      notice.seat !== null &&
      notice.seat !== seatRef.current
    )
      showToast(
        text.current.t('ui.toast.timeout.roll.others', { nick: text.current.name(notice.seat) }),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [session.lastNotice, state]);
  /**
   * Scenario audit group 3 H1: «Поки тебе не було…» once per return. Unlike other notices it comes right after the
   * welcome, so a screen that mounts with it (a return from the hub, a full rejoin) shows it too.
   */
  const shownBotPlayed = useRef<RoomSession['botPlayed']>(null);
  useEffect(() => {
    const n = session.botPlayed;
    if (n === null || n === shownBotPlayed.current || n.notice.kind !== 'botPlayed') return;
    shownBotPlayed.current = n;
    showToast(text.current.t('ui.match.botPlayed', { n: n.notice.turns }));
  }, [session.botPlayed, showToast]);
  const seenRejection = useRef(session.lastRejection);
  useEffect(() => {
    const r = session.lastRejection;
    if (r === null || r === seenRejection.current) return;
    seenRejection.current = r;
    const line = rejectionText(text.current.t, r.code);
    if (line !== null) showOwn(line);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [session.lastRejection]);

  // #67: «Бот-підміна: {nick}» once when the substitute takes another player's seat.
  const seenPresence = useRef(session.presence);
  useEffect(() => {
    const prev = seenPresence.current;
    seenPresence.current = session.presence;
    // Scenario audit r2 group 2 H-2: a seat left with «Вийти» has its own toast, and one out of the game none.
    const skip = new Set(leftSeatSet(session.leftSeats));
    for (const x of session.state?.seats ?? []) if (x.status !== 'active') skip.add(x.seat);
    const seats = newTakeovers(prev, session.presence, seatRef.current, skip);
    const first = seats[0];
    if (first !== undefined)
      showToast(text.current.t('ui.toast.botTakeover.others', { nick: text.current.name(first) }));
    // M1: a friend called in by «Покликати друга» took a bot's seat.
    for (const seat of newFriendSeats(prev, session.presence, seatRef.current))
      showToast(text.current.t('ui.call.joined', { n: String(playerOfSeat(seat)) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [session.presence]);

  const leftSet = useMemo(() => leftSeatSet(session.leftSeats), [session.leftSeats]);
  // Scenario audit r2 group 2 H-2: «{nick}: вихід з гри, грає бот» once when another player leaves with «Вийти».
  const seenLeft = useRef(session.leftSeats);
  useEffect(() => {
    const prev = seenLeft.current;
    seenLeft.current = session.leftSeats;
    for (const seat of newLeavers(prev, session.leftSeats, seatRef.current))
      showToast(text.current.t('ui.hud.leftToast', { nick: text.current.name(seat) }));
  }, [session.leftSeats, showToast]);

  // З930: the table hears when friends may start or may no longer watch, also at the start of the match.
  const watchOn = session.watching?.allowed ?? false;
  const seenWatch = useRef(false);
  useEffect(() => {
    if (seenWatch.current === watchOn) return;
    seenWatch.current = watchOn;
    // It ends with the match by itself: no news on the results.
    if (latest.current?.status === 'finished') return;
    pushToast(text.current.t(watchOn ? 'ui.watch.on' : 'ui.watch.off'));
  }, [watchOn, pushToast]);

  /** issue 99 «Покликати друга»: a one-time link to this bot seat, shared or copied. */
  const callFriend = useCallback(
    async (seat: number): Promise<void> => {
      const result = await createCallLink(
        ENDPOINT,
        await TOKENS.get(),
        session.matchId,
        seat,
        siteOrigin(),
      );
      const say = text.current.t;
      if ('refused' in result) {
        pushToast(
          say(result.refused === 'notCallable' ? 'ui.call.notCallable' : 'ui.hub.noConnection'),
        );
        return;
      }
      if (typeof navigator.share === 'function') {
        await navigator.share({ url: result.link }).catch(() => {});
        return;
      }
      const copied = await copyText(result.link);
      // Without a clipboard the link itself is the toast, so it can still be copied by hand.
      pushToast(copied ? say('ui.call.copied', { n: String(playerOfSeat(seat)) }) : result.link);
    },
    [session.matchId, pushToast],
  );
  /** «Реванш разом» (D19): the same share-or-copy as «Покликати друга», a link for the rematch of this match. */
  const rematchTogether = useCallback(async (): Promise<void> => {
    const result = await createRematchLink(
      ENDPOINT,
      await TOKENS.get(),
      session.matchId,
      siteOrigin(),
    );
    const say = text.current.t;
    if ('refused' in result) {
      pushToast(
        say(
          result.refused === 'notInvitable'
            ? 'ui.rematchTogether.notInvitable'
            : 'ui.hub.noConnection',
        ),
      );
      return;
    }
    if (typeof navigator.share === 'function') {
      await navigator.share({ url: result.link }).catch(() => {});
      return;
    }
    const copied = await copyText(result.link);
    pushToast(copied ? say('ui.rematchTogether.copied') : result.link);
  }, [session.matchId, pushToast]);
  const together =
    state !== null &&
    !isChallenge &&
    !device &&
    rematchTogetherOpen(
      state,
      presenceBySeat(session.presence),
      session.welcome?.seat ?? null,
      firstGame,
      session.timers?.clockMs ?? 0,
    );
  const callable =
    hudState === null || isChallenge || device
      ? new Set<number>()
      : callableSeats(
          hudState,
          presenceBySeat(session.presence),
          session.welcome?.seat ?? null,
          firstGame,
          session.timers?.clockMs ?? 0,
        );
  const zapasLine = zapasBanner(session.timers, session.welcome?.seat ?? null);
  // Scenario audit r1 group 2 M6: the first time the viewer's own «Запас» starts running, one toast says that it is for
  // the whole match and does not refill (a long think early leaves the short turn budget to the end).
  const zapasToldRef = useRef(false);
  useEffect(() => {
    const run = session.zapasRun;
    const own = session.welcome?.seat ?? null;
    if (zapasToldRef.current || run === null || own === null || run.seat !== own) return;
    const id = window.setTimeout(
      () => {
        zapasToldRef.current = true;
        showToast(text.current.t('ui.toast.zapasStarts'));
      },
      Math.max(0, run.inMs),
    );
    return () => window.clearTimeout(id);
  }, [session.zapasRun, session.welcome, showToast]);
  /** Issue 110 decision 9: the person part of a seat's card; a block also mutes the seat's reactions here. */
  const personCard = (seat: number, showName: boolean) => {
    const p = people.bySeat.get(seat);
    if (p === undefined) return null;
    return (
      <PersonActions
        person={p}
        name={personName(p, name(seat))}
        people={people}
        showName={showName}
        onBlocked={() => {
          if (!reactions.muted.has(seat)) reactions.toggleMute(seat);
        }}
      />
    );
  };
  // Issue 103/104: desktop and a phone held sideways keep every decision card in a panel beside the board.
  // Issue 105 decision 3: a tablet held sideways uses the desktop grid.
  const sideGrid = layout === 'desktop' || (layout === 'tablet' && landscape);
  const sidePanel = sideGrid || layout === 'phoneLandscape';
  // Issue 104 decision 2: «Для лівої руки» mirrors the landscape grid (portrait follows with issue 107).
  const leftHand = useLeftHand();
  // UI redesign M1 (plan decision 1): a phone is one screen, the island under the HUD and the dock. M4a: held sideways
  // too, with the players as a rail on the left and the card slot and the dock as a column on the right.
  const frame =
    layout === 'phonePortrait' ||
    layout === 'phoneLandscape' ||
    // UI redesign M4b: a tablet held upright plays in the phone's frame (mock «Tablet»), not a page that scrolls.
    (layout === 'tablet' && !landscape);
  // The strip under an iPhone's clock goes on from the screen's top: the results' veil (results.css), or the field's
  // open water under the HUD's shade (match-frame.css `.match-hud`).
  const water = hubStill(session.roomSkin).water;
  usePageEdge(
    resultsShown && !isChallenge
      ? `color-mix(in srgb, var(--espresso) 94%, ${water})`
      : frame
        ? `color-mix(in srgb, var(--espresso) 55%, ${water})`
        : null,
  );
  const frameRef = useRef<HTMLElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const slotsRef = useRef<HTMLDivElement>(null);
  useMatchFrame(frame, frameRef, hudRef, slotsRef, setSafeArea, layout === 'phoneLandscape');
  useSideGridSafeArea(sideGrid, boardWrap, setSafeArea);
  const cardSlotRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Round 2 H6: one card of the slot in view, the others behind «1 з 2 · Далі в черзі».
  const slotQueue = useSlotQueue(frame, panelRef);
  const dockRef = useRef<HTMLDivElement>(null);
  const [dockBids, setDockBids] = useState<HTMLDivElement | null>(null);
  useShowNewest(frame, [cardSlotRef, dockRef]);
  // A decision card that arrives (buy, auction, offer, choice) is never left under an open sheet: the sheet closes.
  useDecisionCloses(frame, [cardSlotRef, dockRef], () => {
    setSheetTab(null);
    setReactionsOpen(false);
  });
  // Round 2 H6 (u2 M4): a trade draft (the dock, «T», a hint) opens in the slot, which an open sheet keeps out of view.
  useDecisionCloses(frame, [cardSlotRef], () => setSheetTab(null), '.trade-draft');
  /** The sheet the dock opened, or null (frame only; elsewhere the sheet keeps its own state). */
  const [sheetTab, setSheetTab] = useState<SheetTabId | null>(null);
  /** Round 2 H2: the reactions picker the dock opened (frame only). */
  const [reactionsOpen, setReactionsOpen] = useState(false);
  // Re-audit r2 H19: the open sheet lies over the island above the dock; the island rests under it.
  useEffect(() => {
    view?.setCovered('sheet', frame && sheetTab !== null);
  }, [view, frame, sheetTab]);
  // Plan «Аналітика гравців»: which cells players open, from the board, the holdings list or «План».
  const tapTurn = useRef(myTurn);
  tapTurn.current = myTurn;
  useEffect(() => {
    if (picked !== null) cellTap(picked, tapTurn.current);
  }, [picked]);
  /** Island plan I-A3: Enter on a «План» cell opens its card and moves focus into it. */
  const [cardFocus, setCardFocus] = useState(0);
  const pickFromPlan = useCallback(
    (cell: number): void => {
      pickCell(cell);
      if (frame) setSheetTab(null);
      setCardFocus((k) => k + 1);
    },
    [pickCell, frame],
  );
  /** Island plan I-A2: a holdings row picks its cell; in the frame the sheet steps aside for the cell's card. */
  const pickFromList = useCallback(
    (cell: number): void => {
      pickCell(cell);
      if (frame) setSheetTab(null);
    },
    [pickCell, frame],
  );
  /** Re-audit r4 i2 M1, u4 M2: after «Збудувати» the frame's sheet steps aside; the camera comes to the new levels. */
  const closeAfterBuild = useCallback((): void => {
    if (frame) setSheetTab(null);
  }, [frame]);
  /** «Будувати» opens «Моє майно» first; the build button inside is pressed once it is shown. */
  const [buildAsked, setBuildAsked] = useState(false);
  /** Backlog A13 (З467): «Будувати» opened the sheet, so its slot is lit, not «Майно»'s. */
  const [building, setBuilding] = useState(false);
  const [basketOpen, setBasketOpen] = useState(false);
  useEffect(() => {
    if (sheetTab !== 'property') setBuilding(false);
  }, [sheetTab]);
  useEffect(() => {
    if (!buildAsked || sheetTab !== 'property') return;
    setBuildAsked(false);
    const build = document.querySelector('[data-key="build"]');
    if (build?.getAttribute('aria-expanded') !== 'true') pressKey(document, 'build');
    // Backlog A20 (З418): a basket left open comes back into view with its sheet, which starts scrolled to the top.
    else requestAnimationFrame(() => showBasket(document.querySelector('[data-testid="basket"]')));
  }, [buildAsked, sheetTab]);
  /** M4c (mock «Desktop»): the side panel's tab, «Хід / Моє майно / Обмін» (desktop and a sideways tablet). */
  const [panelTab, setPanelTab] = useState<PanelTab>('turn');
  const turnRef = useRef<HTMLDivElement>(null);
  const tradeRef = useRef<HTMLDivElement>(null);
  // Own debt and the fair's discount are cards of «Моє майно» (as the sheet opened for them), and so are the hints'
  // basket and holdings buttons; a trade hint opens «Обмін».
  const ownDebt =
    shownState !== null &&
    session.welcome?.seat != null &&
    activeDebt(shownState)?.debtor === session.welcome.seat;
  /**
   * UI re-audit r7 H1: on a phone own debt holds «Моє майно» open over the card slot, so a draft or an incoming offer
   * (a way out the rules allow, edge-cases 12, 45) stayed under it. While there is one, the debt steps aside to its
   * bottom row, unless the player went back to the debt card; «Обмін» or a new offer brings the trade forward again.
   */
  const incomingKey =
    shownState === null || session.welcome?.seat == null
      ? ''
      : Object.entries((shownState.trades as State['trades'] | undefined) ?? {})
          // An offer from a blocked player is turned down unseen (D324): it shows no card to step aside for.
          .filter(([, o]) => {
            const from = people.bySeat.get(o.from);
            return (
              o.to === session.welcome?.seat && !(from !== undefined && people.blocked(from.userId))
            );
          })
          .map(([id]) => id)
          .join(',');
  const [debtFront, setDebtFront] = useState(false);
  useEffect(() => {
    if (!ownDebt) setDebtFront(false);
  }, [ownDebt]);
  useEffect(() => {
    if (incomingKey !== '') setDebtFront(false);
  }, [incomingKey]);
  const debtAside = frame && ownDebt && (tradeDraft || incomingKey !== '') && !debtFront;
  const fairNow =
    shownState !== null &&
    config !== null &&
    session.welcome?.seat != null &&
    shownState.seats.find((s) => s.seat === session.welcome?.seat)?.fairDiscountThisTurn === true &&
    canBuildNow(shownState, config, session.welcome.seat);
  /** Decisions each tab holds: a tab that is not shown wears their number. */
  const pending: Record<PanelTab, number> = {
    turn: useDecisionCount(sideGrid, turnRef),
    property: ownDebt ? 1 : 0,
    trade: useDecisionCount(sideGrid, tradeRef),
  };
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  // A decision that arrives shows its tab (a card of the turn «Хід», an offer «Обмін», own debt «Моє майно»), unless
  // the tab on screen still holds one: then the arriving one waits behind its tab's mark.
  const showDecision = useCallback((tab: PanelTab): void => {
    setPanelTab((on) => (on !== tab && pendingRef.current[on] > 0 ? on : tab));
  }, []);
  useDecisionCloses(sideGrid, [turnRef], () => showDecision('turn'));
  useDecisionCloses(sideGrid, [tradeRef], () => showDecision('trade'));
  useEffect(() => {
    if (sideGrid && ownDebt) showDecision('property');
  }, [sideGrid, ownDebt, showDecision]);
  useEffect(() => {
    if (sideGrid && fairNow) showDecision('property');
  }, [sideGrid, fairNow, showDecision]);
  useEffect(() => {
    if (!sideGrid) return;
    return onHintAction((a) => setPanelTab(a.kind === 'trade' ? 'trade' : 'property'));
  }, [sideGrid]);
  /** Spec §25 З701: an answered or closed trade leaves an empty tab; the panel goes back to the turn (or the own debt). */
  const leaveTradeTab = (byPlayer: boolean): void => {
    const to: PanelTab = ownDebt ? 'property' : 'turn';
    setPanelTab(to);
    // Closed by the other side or its time, it takes no focus: Enter still presses the turn's main button.
    if (!byPlayer) return;
    // The pressed button went with the card: the keyboard goes on from the tab now open, not from the page's top.
    requestAnimationFrame(() => {
      if (document.activeElement !== null && document.activeElement !== document.body) return;
      document.getElementById(tabId(PANEL_ID, to))?.focus({ preventScroll: true });
    });
  };
  const sheetControl = frame
    ? {
        open: sheetTab !== null,
        tab: sheetTab ?? 'property',
        onOpen: (tab: SheetTabId) => setSheetTab(tab),
        onClose: () => setSheetTab(null),
      }
    : undefined;
  const me = session.welcome?.seat ?? null;
  /** Round 2 (u2 M5 / u4 M6): with no full group «Будувати» in the dock is grey and says why, not the same sheet. */
  const noGroup =
    state !== null &&
    config !== null &&
    me !== null &&
    state.status === 'playing' &&
    buildGroups(state, config, me).length === 0;
  const maxedBuild =
    state !== null &&
    config !== null &&
    me !== null &&
    state.status === 'playing' &&
    allLevelsMax(state, config, me);
  // The sheet's summary row gives way to the dock in the frame: the place by capital (D5) shows in the HUD band.
  // Scenario audit r2 group 2 L-7: a seat out of the game has no place among the active ones («Місце 4 з 3»).
  const at =
    shownState !== null &&
    config !== null &&
    me !== null &&
    shownState.seats.find((s) => s.seat === me)?.status === 'active'
      ? placeOf(shownState, config, me)
      : null;
  const placeLine =
    at === null
      ? null
      : at.place === 1
        ? t('ui.hud.first')
        : t('ui.hud.place', { place: at.place, amount: formatAmount(locale, at.gap) });
  const placeSaid =
    at === null || shownState === null
      ? null
      : t('ui.hud.placeA11y', {
          place: at.place,
          players: shownState.seats.filter((s) => s.status === 'active').length,
          amount: formatAmount(locale, at.gap),
        });
  const challengeGoal = challenge !== undefined &&
    shownState !== null &&
    config !== null &&
    session.welcome?.seat != null && (
      <ChallengeGoal
        run={challenge}
        state={shownState}
        config={config}
        me={session.welcome.seat}
        settled={!eventsPlaying}
        onLeave={onLeave}
      />
    );
  // Round 2 fix H17: a bot deciding on a still board shows it over its token.
  const boardPlaying = useBoardPlaying(moneyFeed);
  const thinkingSeat =
    state?.status === 'playing' &&
    turnCue.other !== null &&
    thinks(presenceBySeat(session.presence).get(turnCue.other)?.control)
      ? turnCue.other
      : null;
  const canSendReaction = onReact !== undefined && canReact(state, me);
  // A picker that goes away (the seat can no longer react) does not come back open.
  useEffect(() => {
    if (!canSendReaction) setReactionsOpen(false);
  }, [canSendReaction]);
  // M2: «Здатися» in the match menu for a seat that still plays; «Вийти» for any seat while the match runs.
  const stillPlaying =
    state?.status === 'playing' && state.seats.some((s) => s.seat === me && s.status === 'active');
  // Scenario audit r1 group 2 H5: a seat that surrendered or went bankrupt watches the rest; it is told so.
  const outOfMatch =
    state?.status === 'playing' && state.seats.some((s) => s.seat === me && s.status !== 'active');
  const outBankrupt =
    outOfMatch && state.seats.some((s) => s.seat === me && s.status === 'bankrupt');
  // Scenario audit r7 group 3 (spec §25 З405): one who surrendered or watches is told whom the pause waits for, in the
  // banner they already have (one slot over the board), with no «Продовжити?»: they neither hold nor lift it.
  const pauseWaits =
    state !== null && state.status !== 'finished' && session.soloPaused
      ? pauseWaitsFor(state.seats, session.presence, session.leftSeats, me)
      : null;
  const pauseLine =
    pauseWaits === null || pauseWaits.length === 0
      ? null
      : t('ui.solo.pausedWaits', { names: pauseWaits.map(name).join(', ') });
  // Scenario audit r5 group 2 L-8 (spec §25 З421): when two or more people left, the card does not say «Суперник».
  const goneHumans = state === null ? 0 : goneOthers(session.players, state.seats, leftSet, me);
  const playOnText = t(goneHumans >= 2 ? 'ui.playOn.textMany' : 'ui.playOn.text');
  const playOnCard = state?.status === 'playing' && session.playOn !== null && (
    <DecisionCard
      className="rl-card"
      testId="play-on"
      tone="honey"
      icon={<Icon name="clock" />}
      label={playOnText}
      title={playOnText}
    >
      <div className="card-actions">
        <ContextButton onClick={() => onPlayOn?.()}>{t('ui.playOn.continue')}</ContextButton>
      </div>
    </DecisionCard>
  );
  // Round 2 (u2 M3): on a phone the global event is a line of the HUD, not a card of the slot.
  const cardPanel = (
    <CardPanel
      key={`card-${owner}`}
      session={shownSession}
      held={hold.stale}
      leaving={hold.leaving}
      send={send}
      drawn={drawn}
      skin={skin}
      globalApart={frame}
    />
  );
  const auctionCard = (
    <AuctionCard
      session={session}
      send={send}
      skin={skin}
      bidsTarget={frame ? dockBids : null}
      round={ask?.kind === 'auction' ? round : null}
    />
  );
  // The auction card follows the live state (its bids run on their own timers): while it is open, the action bar does
  // not hold the buy card that led to it, so the two never share the dock.
  const auctionLive = state !== null && activeAuction(state) !== null;
  // З1000: while the device goes round or lies on the table, nobody has a turn's button.
  const actionBar = ask === null && (
    <ActionBar
      key={`bar-${owner}`}
      session={auctionLive ? session : shownSession}
      held={!auctionLive && hold.stale}
      leaving={!auctionLive && hold.leaving}
      send={sendFromBar}
      skin={skin}
      firstGame={firstGame}
      goalSeen={<CardSeen card="goal" />}
      tradeDraft={tradeDraft}
    />
  );
  const reactionPicker =
    onReact !== undefined && canSendReaction ? (
      <ReactionPicker
        onReact={onReact}
        {...(frame
          ? {
              open: reactionsOpen,
              onOpenChange: (open: boolean) => {
                setReactionsOpen(open);
                // Round 2 H2: one panel over the island at a time, the picker or the sheet.
                if (open) setSheetTab(null);
              },
            }
          : {})}
      />
    ) : null;
  // D324: offers from a player blocked here are rejected without a card.
  const blockedSeat = (seat: number): boolean => {
    const p = people.bySeat.get(seat);
    return p !== undefined && people.blocked(p.userId);
  };
  // M4c: on desktop and a sideways tablet the reactions sit under the journal (mock «Desktop»), not in «Обмін».
  const tradePanel = (
    <TradePanel
      key={`trade-${owner}`}
      session={session}
      send={send}
      skin={skin}
      beside={sideGrid || frame ? null : reactionPicker}
      blockedSeat={blockedSeat}
      {...(round === null
        ? {}
        : { personAt: (seat: number) => round.people.some((p) => p.seat === seat) })}
      onOffer={(to, maxed) => {
        if (maxed) maxedOffer.current.add(to);
        else maxedOffer.current.delete(to);
      }}
      onDraft={setTradeDraft}
      {...(sideGrid ? { tab: { shown: panelTab === 'trade', onRest: leaveTradeTab } } : {})}
    />
  );
  const hintCard = (
    <HintCard
      key={`hint-${owner}`}
      session={session}
      cellName={(cell) => cellName(t, cell, skin, locale)}
    />
  );
  /** З1000: the board first shows what has just happened, then the device goes on. */
  const passCard = round !== null &&
    ask?.kind === 'pass' &&
    me === null &&
    !eventsPlaying &&
    !hold.stale && (
      <PassCard
        key={`pass-${ask.to}-${ask.why}`}
        ask={ask}
        phone={layout.startsWith('phone')}
        onTake={round.take}
      />
    );
  /**
   * Re-audit r3 A6 (u1 M6): on desktop and a sideways tablet the «Хід» tab was 500 px of empty cream while the own turn
   * waited on «Кинути» or «Завершити хід». It shows the card of the cell the viewer stands on, from the picture the
   * board has played; any card of the turn (event, auction, hint) puts it away (layout-wide.css).
   */
  const turnOffer =
    frame || shownState === null || config === null ? null : offerFor(shownState, config, me);
  const turnIdle =
    turnOffer !== null &&
    shownState !== null &&
    ((turnOffer.kind === 'roll' && firstGameCard(shownState, turnOffer, firstGame) === null) ||
      turnOffer.kind === 'end');
  const myCell = shownState?.seats.find((x) => x.seat === me)?.position ?? null;
  const turnCell = turnIdle && shownState !== null && config !== null && myCell !== null && (
    <CellCard
      inPanel
      state={shownState}
      config={config}
      cell={myCell}
      skin={skin}
      you={me}
      atTop={false}
    />
  );
  /** Spec §25 З702: in others' turn the tab says who moves next and shows the cell of the one who moves now. */
  const turnWait = turnOffer?.kind === 'otherTurn' && shownState !== null && config !== null && (
    <TurnWait
      state={shownState}
      config={config}
      me={me}
      skin={skin}
      place={
        placeLine === null || isChallenge ? null : (
          <p className="rl-chip" data-testid="turn-place">
            <span aria-hidden="true">{placeLine}</span>
            <span className="visually-hidden">{placeSaid}</span>
          </p>
        )
      }
    />
  );
  const situation = session.calledIn &&
    state !== null &&
    config !== null &&
    session.welcome !== null &&
    session.welcome.seat !== null && (
      <Situation
        state={state}
        config={config}
        seat={session.welcome.seat}
        clockMs={session.timers?.clockMs ?? 0}
        skin={skin}
      />
    );
  // Plan «Аналітика гравців» (texts-v1 §10 `game_leave`): where players drop a running match, by surrender or exit.
  const trackLeave = (kind: 'surrender' | 'leave'): void => {
    // Only a seat still in play: a spectator, or a seat that surrendered and now exits, does not count twice.
    if (state?.status !== 'playing' || !stillPlaying || isChallenge || device) return;
    analytics().track('game_leave', { match_id: session.matchId, kind, round: state.round });
  };
  const leaveMatch = (): void => {
    trackLeave('leave');
    onLeave();
  };
  const manage = (
    <ManagePanel
      key={`manage-${owner}`}
      session={session}
      send={send}
      onLeave={leaveMatch}
      skin={skin}
      recommend={firstGame}
      exitInMenu
      onHighlights={setHighlights}
      listAlways
      onPickCell={pickFromList}
      pickedCell={picked}
      onBuild={closeAfterBuild}
      closeBasketAfterBuild={frame}
      onBasket={setBasketOpen}
      whoseList={sideGrid}
    />
  );
  // M2: the settings, «Як грати», «Здатися» and «Вийти» live in «☰»; M4b: on desktop and a sideways tablet too.
  const matchMenu = (
    <MatchMenu
      config={config}
      skin={skin}
      playing={stillPlaying}
      running={state?.status === 'playing'}
      out={outOfMatch}
      round={state?.round}
      withLabels={layout !== 'desktop'}
      side={sideGrid}
      soloPause={(session.presence?.seats ?? []).filter((p) => p.control !== 'bot').length === 1}
      watching={session.watching}
      {...(onWatch === undefined ? {} : { onWatch })}
      challenge={isChallenge}
      device={device}
      together={round !== null}
      onSurrender={() => {
        trackLeave('surrender');
        send({ type: 'FORFEIT' });
      }}
      onLeave={outOfMatch ? onLeave : leaveMatch}
      {...(onA11yTempo === undefined ? {} : { onA11yTempo })}
      callSeats={[...callable].map((seat) => ({ seat, name: name(seat) }))}
      onCallFriend={(seat) => void callFriend(seat)}
      {...(together && state?.status === 'playing'
        ? { onRematchTogether: () => void rematchTogether() }
        : {})}
    />
  );
  const hudAreas = (
    <>
      <div className="match-area match-area--clock">
        {/* Re-audit r3 u3 M1: the doubles chip, the round and the turn ring follow the board, as the cards do. */}
        {shownState !== null && (
          <ClockBar
            session={session}
            state={shownState}
            extraRound={
              extraRoundFrom.current !== null && shownState.round >= extraRoundFrom.current
            }
            withRound
            doublesBadge={frame}
          />
        )}
        {!frame && challengeGoal}
      </div>
      <div className="match-area match-area--players">
        {hudState !== null && (
          <PlayerPanel
            state={hudState}
            skin={skin}
            you={session.welcome?.seat ?? null}
            compact={frame}
            thinking={turnCue.other}
            left={leftSet}
            zapas={zapasBySeat(session.timers)}
            zapasRun={session.zapasRun}
            presence={presenceBySeat(session.presence)}
            slow={new Set(session.slowSeats)}
            botStyles={new Map(session.botStyles.map((x) => [x.seat, x.style]))}
            bubbles={reactions.bubbles}
            muted={reactions.muted}
            onToggleMute={reactions.toggleMute}
            callable={callable}
            onCallFriend={(seat) => void callFriend(seat)}
            {...(together && state?.status === 'playing'
              ? { onRematchTogether: () => void rematchTogether() }
              : {})}
            person={(seat) => personCard(seat, false)}
            holdings={holdingCounts(hudState)}
            {...(stillPlaying
              ? {
                  onTrade: (seat: number) =>
                    requestHintAction({
                      kind: 'trade',
                      target: seat,
                      cell: null,
                      cash: 0,
                      give: null,
                      from: 'card',
                    }),
                }
              : {})}
            appearance={appearanceMap(session.appearance, 'seat')}
            moneyFeed={moneyFeed}
            mode={motion.mode}
            wake={wakeMotion}
          />
        )}
        {/* M4c (mock «Desktop»): the journal under the players, newest first (spec §14). */}
        {sideGrid && (
          <section className="side-journal rl-card" aria-labelledby="side-journal-title">
            <header>
              <h2 id="side-journal-title">{t('ui.plan.journal')}</h2>
              {state !== null && <span>{t('ui.card.round', { n: state.round })}</span>}
            </header>
            <JournalList journal={journal} you={session.welcome?.seat ?? null} />
          </section>
        )}
        {sideGrid && reactionPicker !== null && (
          <div className="side-reactions">{reactionPicker}</div>
        )}
      </div>
    </>
  );
  // Children read the skin-aware `t` from context (useI18n), like this component.
  // Scenario audit r6 group 7 C-1 (spec §25 З406): the match's banners stack in one column. Each stood at the same spot,
  // and «Запас скінчився» lay over «Бот грає за тебе · Я тут»: the seat could not be taken back. In the frame the column
  // stands over the card slot and the dock (the board's layer lies under them), on the desktop page in the board column.
  const banners = (
    <div className="match-banners">
      {state?.status === 'playing' &&
        botPlaysForMe(session.presence, session.welcome?.seat ?? null) && (
          <Banner tone="hint" className="banner bot-plays">
            <button type="button" data-testid="im-back" onClick={onImBack}>
              {t('ui.banner.botPlays')}
            </button>
          </Banner>
        )}
      {outOfMatch && (
        <Banner tone="hint" className="banner out-banner" testId="out-banner">
          {pauseLine !== null && (
            <span className="pause-waits" data-testid="pause-waits">
              {pauseLine}
            </span>
          )}
          {/* Clarity audit r4 M4 (D493): after a bankruptcy the banner says where the property went. */}
          {t(outBankrupt ? 'ui.banner.outBankrupt' : 'ui.banner.out')}{' '}
          <Button variant="text" data-testid="out-leave" onClick={onLeave}>
            {t('ui.room.toHub')}
          </Button>
        </Banner>
      )}
      {!outOfMatch && pauseLine !== null && (
        <Banner tone="hint" className="banner" testId="pause-waits">
          {pauseLine}
        </Banner>
      )}
      {state?.status === 'playing' && zapasLine !== null && (
        <Banner tone="hint" className="banner" testId="zapas-banner">
          {t(zapasLine.key, { sec: zapasLine.sec })}
        </Banner>
      )}
    </div>
  );
  const screen = (
    <main
      ref={frameRef}
      className={`screen match ${layout}${sideGrid ? ' side-grid' : ''}${frame ? ' frame' : ''}${frame && ownDebt && !debtAside ? ' debt-sheet' : ''}${leftHand && (layout === 'phoneLandscape' || layout === 'phonePortrait') ? ' left-hand' : ''}`}
      style={skinGroupVars(skin)}
    >
      <SkipToActions />
      {/* Issue 103: on desktop each area is a grid cell; elsewhere the areas are `display: contents`. M1: in the frame the
       clock and the players are the HUD band over the island. */}
      {frame ? (
        <div className="match-hud" ref={hudRef}>
          {hudAreas}
          {challengeGoal}
          {placeLine !== null && !isChallenge && (
            <p className="rl-chip match-place" data-testid="hud-place">
              <span aria-hidden="true">{placeLine}</span>
              <span className="visually-hidden">{placeSaid}</span>
            </p>
          )}
          {matchMenu}
          <GlobalBanner session={shownSession} skin={skin} className="global-banner hud-global" />
        </div>
      ) : (
        hudAreas
      )}
      <div className="match-area match-area--board">
        {state !== null && config !== null && (
          <PlanLayer
            state={state}
            config={config}
            you={session.welcome?.seat ?? null}
            timers={session.timers}
            matchId={session.matchId}
            zapas={zapasBySeat(session.timers)}
            skin={skin}
            journal={journal}
            onPreview={previewCell}
            onPick={pickFromPlan}
          />
        )}
        <p className="visually-hidden" aria-live="polite" data-testid="say-polite">
          {said.polite}
        </p>
        <p className="visually-hidden" aria-live="assertive" data-testid="say-assertive">
          {said.assertive}
        </p>
        <p className="visually-hidden" aria-live="polite" data-testid="reaction-live">
          {reactions.latest !== null &&
            t('ui.react.said', {
              nick: name(reactions.latest.seat),
              text: reactionText(reactions.latest.id, t),
            })}
        </p>
        {!frame && banners}
        {state?.status === 'finished' && finalePlayed && config !== null && !isChallenge && (
          <Results
            state={state}
            config={config}
            left={leftSet}
            you={session.welcome?.seat ?? null}
            onLeave={onLeave}
            goalsBefore={goalsBefore}
            {...(xpCut === undefined ? {} : { xpCut })}
            clockMs={session.timers?.clockMs ?? null}
            newcomerRoom={session.newcomerRoom}
            wake={wakeMotion}
            mode={motion.mode}
            rematch={session.rematch}
            rematchFailed={
              session.rematchFailed?.notice.kind === 'rematchFailed'
                ? session.rematchFailed.notice
                : null
            }
            voters={rematchVoters(
              session.presence?.seats ?? [],
              leftSet,
              session.rematch?.of ?? null,
            )}
            {...(onRematch === undefined ? {} : { onRematch })}
            rematchOpenUntil={rematchOpenUntil}
            rematchGuests={session.rematchGuests}
            {...(onPlayAgain === undefined ? {} : { onPlayAgain })}
            person={(seat) => personCard(seat, true)}
            aside={
              <>
                {rest.card && <BreakCard onOk={rest.ackCard} />}
                {device && (
                  <p className="meta" data-testid="device-no-rewards">
                    {t('ui.device.noRewards')}
                  </p>
                )}
                <PushAsk withFriend={people.withFriend} />
              </>
            }
            league={session.leaguePoints}
            leagueSkip={session.leagueSkip}
            matchRewards={session.matchRewards}
            fieldRewards={session.fieldRewards}
            xpZero={session.xpZero}
            roleGain={session.roleGain}
            appearance={appearanceMap(session.appearance, 'seat')}
            {...(device ? { loadRewards: noRewards } : {})}
            {...(matchId !== '' && !device && session.welcome?.seat != null
              ? {
                  story: (
                    <MatchStory
                      matchId={matchId}
                      you={session.welcome.seat}
                      cellLabel={(cell) => skinCellName(skin, cell, locale) ?? cellName(t, cell)}
                      groupLabel={(g) => skinGroupName(skin, g, locale) ?? g}
                    />
                  ),
                }
              : {})}
            share={{
              skin: session.roomSkin,
              look: looks.get(playerOfSeat(session.welcome?.seat ?? 0)),
              say: pushToast,
            }}
            {...(together && onRematch !== undefined
              ? { onRematchTogether: () => void rematchTogether() }
              : {})}
            firstGame={
              firstGame && onFriends !== undefined && onNewGame !== undefined
                ? {
                    onFriends,
                    onNewGame,
                    why,
                    cellLabel: (cell) => skinCellName(skin, cell, locale) ?? cellName(t, cell),
                  }
                : null
            }
          />
        )}
        {!sidePanel && !frame && playOnCard}
        {board === null && <LoadingBoard />}
        <div className="board-wrap" ref={boardWrap} onPointerLeave={onBoardLeave}>
          <TurnBanner own={turnCue.own} heard={takeHeardHidden} />
          {thinkingSeat !== null && !boardPlaying && (
            <ThinkingBubble seat={thinkingSeat} locate={tokenOnPage} wrap={boardWrap} />
          )}
          <BoardCanvas
            fill={frame || sideGrid}
            onReady={onReady}
            onTap={onBoardTap}
            onScale={onScale}
            onResize={onResize}
            {...(layout === 'desktop' ? { onHover: onBoardHover } : {})}
          />
          {hoverTip !== null && (
            <p
              className="board-tip"
              role="tooltip"
              data-testid="board-tip"
              style={{ left: hoverTip.left, top: hoverTip.top }}
              // The tip may cover a cell: a click on it goes to the board under it.
              onClick={(e) => {
                const box = board?.app.canvas.getBoundingClientRect();
                hideTip();
                if (box === undefined || box.width === 0) return;
                const k = board === null ? 1 : board.app.screen.width / box.width;
                onBoardTap((e.clientX - box.left) * k, (e.clientY - box.top) * k);
              }}
            >
              {skinCellName(skin, hoverTip.cell, locale) ?? cellName(t, hoverTip.cell)}
            </p>
          )}
          {layout === 'desktop' && view !== null && (
            <ZoomControls onZoom={zoomBoard} onCentre={centreBoard} />
          )}
          {frame && view !== null && (
            <ZoomButtons onZoom={zoomBoard} onCentre={centreBoard} zoomed={zoomedIn} />
          )}
          {!frame && picked !== null && state !== null && config !== null && (
            <CellCard
              state={state}
              config={config}
              cell={picked}
              skin={skin}
              you={session.welcome?.seat ?? null}
              atTop={view?.cardAtTop(picked) ?? false}
              onClose={closePicked}
              floating
              focusKey={cardFocus}
              onFocused={() => setCardFocus(0)}
            />
          )}
        </div>
      </div>
      <div className="match-area match-area--panel" ref={panelRef}>
        {frame ? (
          <>
            {slotQueue.total > 1 && (
              <div
                className="slot-queue"
                role="group"
                aria-label={t('ui.cardQueue.a11y', { n: slotQueue.pos, total: slotQueue.total })}
                data-testid="slot-queue"
              >
                <span className="rl-chip" aria-hidden="true">
                  {t('ui.cardQueue.pos', { n: slotQueue.pos, total: slotQueue.total })}
                </span>
                <span className="visually-hidden" aria-live="polite">
                  {t('ui.cardQueue.a11y', { n: slotQueue.pos, total: slotQueue.total })}
                </span>
                {/* Re-audit r3 u2 L12: the row says which card waits. */}
                <Button
                  onClick={slotQueue.next}
                  data-testid="slot-queue-next"
                  className="slot-queue-next"
                >
                  <span className="slot-queue-name">
                    {slotQueue.nextName === null
                      ? t('ui.cardQueue.next')
                      : // Clarity audit r2 match M9: on the last card the button goes back to the first.
                        // UI re-audit r6 M1 (D500): short, so the card's name fits.
                        slotQueue.pos === slotQueue.total
                        ? t('ui.cardQueue.backShort', { card: slotQueue.nextName })
                        : t('ui.cardQueue.nextShort', { card: slotQueue.nextName })}
                  </span>
                </Button>
              </div>
            )}
            {/* M1: one card slot over the dock; the dock holds the hero button and the five slots. */}
            <div className="card-slot" ref={cardSlotRef}>
              {/* Island plan I-G3: the picked cell's card in the slot, the camera brings the cell above it. */}
              {picked !== null && state !== null && config !== null && (
                <CellCard
                  state={state}
                  config={config}
                  cell={picked}
                  skin={skin}
                  you={session.welcome?.seat ?? null}
                  atTop={false}
                  onClose={closePicked}
                  focusKey={cardFocus}
                  onFocused={() => setCardFocus(0)}
                />
              )}
              {playOnCard}
              {passCard}
              {cardPanel}
              {auctionCard}
              {tradePanel}
              {hintCard}
              {situation}
            </div>
            <div className="rl2-dock match-dock" ref={dockRef}>
              {/* Plan screen «Аукціон»: the bids take the hero row; «Пас» stays in the card. */}
              <div className="dock-bids" ref={setDockBids} />
              {actionBar}
              <div
                className="slots"
                role="group"
                aria-label={t('ui.dock.label')}
                ref={slotsRef}
                data-testid="dock-slots"
              >
                <MatchDock
                  // Own debt holds «Моє майно» open by itself: its slot is lit then too (backlog A13).
                  sheet={ownDebt && !debtAside ? 'property' : sheetTab}
                  building={building && basketOpen && !ownDebt}
                  onTrade={() => setDebtFront(false)}
                  onSheet={(tab) => {
                    if (tab === 'property') setDebtFront(true);
                    setReactionsOpen(false);
                    if (tab === 'property' && sheetTab === tab && building && basketOpen) {
                      // From the basket to the holdings under it, in the same sheet.
                      setBuilding(false);
                      showHoldings(document.querySelector('.match-sheet [data-testid="holdings"]'));
                      return;
                    }
                    setSheetTab((open) => (open === tab ? null : tab));
                  }}
                  onBuild={() => {
                    // Clarity audit r4 M4 (D493): out of the match, «Будувати» says why, not «збери групу».
                    if (outOfMatch) {
                      pushToast(t('ui.banner.outBankrupt'));
                      return;
                    }
                    if (noGroup) {
                      pushToast(t('ui.build.needGroup'));
                      return;
                    }
                    if (maxedBuild) {
                      pushToast(t('ui.build.maxed'));
                      return;
                    }
                    if (sheetTab === 'property' && building && basketOpen) {
                      setSheetTab(null);
                      return;
                    }
                    setSheetTab('property');
                    setBuilding(true);
                    setBuildAsked(true);
                  }}
                  buildUnavailable={outOfMatch || noGroup || maxedBuild}
                  tradeClosed={outOfMatch || state?.status !== 'playing' || state.lastRound}
                  reactions={canSendReaction}
                  reactionsOpen={reactionsOpen && reactionPicker !== null}
                />
              </div>
            </div>
            {/* Round 2 H2: the picker is out of the card slot (it scrolls and clips) and over the island. */}
            {reactionPicker !== null && <div className="frame-reactions">{reactionPicker}</div>}
          </>
        ) : (
          <>
            {/* M4b–M4c (mock «Desktop»): the tabs and «☰» head the panel; the turn's main button stays at its foot. */}
            <div className="panel-head">
              <Tabs
                label={t('ui.panel.tabs')}
                items={PANEL_TABS.map((id) => {
                  const label = t(PANEL_TAB_LABEL[id]);
                  const n = id === panelTab ? 0 : pending[id];
                  return n === 0
                    ? { id, label, testId: `panel-tab-${id}` }
                    : {
                        id,
                        label,
                        testId: `panel-tab-${id}`,
                        badge: n,
                        badgeLabel: t('ui.dock.badgeA11y', { label, n }),
                      };
                })}
                value={panelTab}
                onChange={setPanelTab}
                tone="hud"
                idPrefix={PANEL_ID}
                controls={panelOf}
              />
              {matchMenu}
            </div>
            <div className="panel-body">
              {/* Issue 103 decision 3, 104 decision 1: every decision card is in the panel, beside the board. The
               panels stay mounted when hidden: they hold their own state (basket, draft, open cards). A key that
               presses a button of a hidden panel («B», «T») shows that panel. */}
              <div
                ref={turnRef}
                role="tabpanel"
                id={panelOf('turn')}
                aria-labelledby={tabId(PANEL_ID, 'turn')}
                hidden={panelTab !== 'turn'}
                data-testid="panel-turn"
                tabIndex={0}
                onClickCapture={() => setPanelTab('turn')}
              >
                {sidePanel && playOnCard}
                {passCard}
                {cardPanel}
                {auctionCard}
                {hintCard}
                {situation}
                {turnCell}
                {turnWait}
              </div>
              <div
                role="tabpanel"
                id={panelOf('property')}
                aria-labelledby={tabId(PANEL_ID, 'property')}
                hidden={panelTab !== 'property'}
                data-testid="panel-property"
                tabIndex={0}
                onClickCapture={() => setPanelTab('property')}
              >
                {manage}
              </div>
              <div
                ref={tradeRef}
                role="tabpanel"
                id={panelOf('trade')}
                aria-labelledby={tabId(PANEL_ID, 'trade')}
                hidden={panelTab !== 'trade'}
                data-testid="panel-trade"
                tabIndex={0}
                onClickCapture={() => setPanelTab('trade')}
              >
                {tradePanel}
              </div>
            </div>
            {actionBar}
          </>
        )}
        {frame && (
          <MatchSheet
            state={shownState}
            config={config}
            me={me}
            journal={journal}
            control={sheetControl}
            debtAside={debtAside ? { onBack: () => setDebtFront(true) } : undefined}
          >
            {manage}
          </MatchSheet>
        )}
        <ToastStack
          toasts={toasts}
          onDismiss={dismissToast}
          label={t('ui.toasts.label')}
          testId="toasts"
          newestTestId="toast"
        />
        <p
          ref={debug}
          className="debug"
          data-motion="idle"
          data-camera="still"
          data-testid="match"
          data-seat={session.welcome?.seat ?? 'spectator'}
          data-seq={state?.seq ?? ''}
          aria-hidden="true"
        />
      </div>
      {frame && banners}
    </main>
  );
  return (
    <TranslateProvider t={t}>
      <SkinArtProvider imageUrl={skinImage}>
        <SeatNamesProvider value={name}>
          <SeatColoursProvider value={colourOf}>
            <SeatPortraitsProvider value={portraitId}>{screen}</SeatPortraitsProvider>
          </SeatColoursProvider>
        </SeatNamesProvider>
      </SkinArtProvider>
    </TranslateProvider>
  );
}

type PanelTab = 'turn' | 'property' | 'trade';
const PANEL_TABS: readonly PanelTab[] = ['turn', 'property', 'trade'];
const PANEL_TAB_LABEL = {
  turn: 'ui.panel.turn',
  property: 'ui.property.open',
  trade: 'ui.trade.open',
} as const satisfies Record<PanelTab, string>;
const PANEL_ID = 'match-panel';
/** Id of one desktop panel, the tab's `aria-controls` (re-audit u5 L3). */
const panelOf = (tab: string): string => `${PANEL_ID}-${tab}`;

/** Redesign G1: the centre of `seat`'s cash in the HUD, in viewport px; null while it is not laid out. */
function cashCentre(seat: number): { x: number; y: number } | null {
  const el = document.querySelector(
    `[data-testid="player"][data-seat="${seat}"] [data-testid="cash"]`,
  );
  const r = el?.getBoundingClientRect();
  if (r === undefined || r.width === 0) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Round-2 audit (u2 L6): properties per seat, for the player card. */
function holdingCounts(state: State): ReadonlyMap<number, number> {
  const counts = new Map<number, number>();
  for (const cell of state.cells) {
    if (cell.owner !== null) counts.set(cell.owner, (counts.get(cell.owner) ?? 0) + 1);
  }
  return counts;
}
