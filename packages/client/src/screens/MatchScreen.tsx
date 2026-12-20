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
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Application } from 'pixi.js';
import type { ClientIntent, WireEvent } from '@rollisle/protocol';
import { BoardCanvas } from '../board/BoardCanvas.tsx';
import { BoardView } from '../board/boardView.ts';
import { BOARD_COVER_SELECTOR, coveredBottom } from '../board/inset.ts';
import { loadSkin } from '../skin/loadSkin.ts';
import { skinGroupVars } from '../skin/palette.ts';
import { packUrl } from '../skin/roomSkin.ts';
import { skinSource } from '../skin/source.ts';
import { skinTerms, withSkinTerms } from '../skin/terms.ts';
import { LoadingBoard } from '../match/LoadingBoard.tsx';
import { HowToPlay } from '../glossary/HowToPlay.tsx';
import type { SkinManifest } from '@rollisle/skins';
import { jailCell, playerOfSeat, tokenPositions, type Config, type State } from '../board/model.ts';
import type { GameEvent, PlayedEvent } from '../events/eventQueue.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { TranslateProvider, useI18n } from '../i18n/I18nProvider.tsx';
import { ActionBar } from '../match/ActionBar.tsx';
import { AuctionCard } from '../match/AuctionCard.tsx';
import { ZoomControls, ZOOM_STEP } from '../board/ZoomControls.tsx';
import { useLandscape, useLayoutClass } from '../layout/useLayoutClass.ts';
import { SkinArtProvider, type SkinImageUrl } from '../skin/SkinArt.tsx';
import { CardPanel, withSpareDie, type DrawnCard } from '../match/CardPanel.tsx';
import { ClockBar } from '../match/ClockBar.tsx';
import { roleGain } from '../match/roleGain.ts';
import { journalLine } from '../match/journal.ts';
import { Results } from '../match/Results.tsx';
import { ContextButton, DecisionCard } from '../ui/index.ts';
import { ManagePanel } from '../match/ManagePanel.tsx';
import { MatchSheet } from '../match/MatchSheet.tsx';
import { TradePanel } from '../match/TradePanel.tsx';
import { PlayerPanel } from '../match/PlayerPanel.tsx';
import { zapasBanner, zapasBySeat } from '../match/zapas.ts';
import { cardOptionLabel, noticeText, rejectionText, threeDoublesText } from '../match/toasts.ts';
import { botPlaysForMe, newTakeovers, presenceBySeat } from '../match/presence.ts';
import type { RoomSession } from '../net/session.ts';
import { MotionQueue } from '../motion/queue.ts';
import { cameraCue } from '../motion/cues.ts';
import { useMotionSettings } from '../motion/settings.ts';
import { MotionSettings } from '../settings/MotionSettings.tsx';
import { SoundSettings } from '../settings/SoundSettings.tsx';
import { audio } from '../audio/engine.ts';
import { STATE_CUES, type SfxId } from '../audio/ids.ts';
import { sfxFor, type CueContext } from '../audio/cues.ts';
import { useSoundSettings } from '../audio/settings.ts';
import { OTHERS_FACTOR } from '../motion/timing.ts';
import type { ReactionId } from '@rollisle/protocol';
import { canReact, reactionText } from '../reactions/reactions.ts';
import { ReactionPicker } from '../reactions/ReactionPicker.tsx';
import { useReactions } from '../reactions/useReactions.ts';
import { isFirstGame } from '../net/connection.ts';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { createCallLink, createRematchLink } from '../net/invite.ts';
import { callableSeats, rematchTogetherOpen } from '../match/callFriend.ts';
import { Situation } from '../match/Situation.tsx';
import { Announcer, announcement } from '../plan/announce.ts';
import { useTimerSay } from '../plan/useTimerSay.ts';
import { focusMainOnTurn, onMatchKey } from '../plan/matchKeys.ts';
import { shortcutsOn } from '../settings/shortcuts.ts';
import { useLeftHand } from '../settings/leftHand.ts';
import { JOURNAL_MAX, PlanLayer, type JournalLine } from '../plan/PlanLayer.tsx';
import { useWhy } from '../match/useWhy.ts';
import { usePeople } from '../match/usePeople.ts';
import { PushAsk } from '../push/PushAsk.tsx';
import { BreakCard } from '../match/BreakCard.tsx';
import { useBreakReminder } from '../match/useBreakReminder.ts';
import { useYourTurnNotice } from '../push/useYourTurnNotice.ts';
import { PersonActions, personName } from '../match/PersonActions.tsx';
import { skinCellName, skinCellShortName } from '../match/buyCard.ts';
import { CellCard } from '../match/CellCard.tsx';
import { cellName } from '../match/CardPanel.tsx';

/** Feed of `events` messages from the room connection. */
export type EventFeed = (
  listener: (seq: number, events: readonly WireEvent[]) => void,
) => () => void;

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
  /** «Грати далі» closes the C14 card (D243). */
  readonly onPlayOn?: () => void;
  /** issue 101: send a quick phrase or emoji. */
  readonly onReact?: (id: ReactionId) => void;
  /** «Перша гра» results (#95 decision 7): «Зіграти з друзями». */
  readonly onFriends?: () => void;
  /** «Нова гра» after a bankruptcy in the first game. */
  readonly onNewGame?: () => void;
}

/** How long a result toast stays up. */
const TOAST_MS = 3000;
/** How long a drawn event card stays up. */
const CARD_MS = 5000;

export function MatchScreen({
  session,
  feed,
  send,
  onImBack,
  onA11yTempo,
  onLeave,
  onRematch,
  onPlayOn,
  onReact,
  onFriends,
  onNewGame,
}: MatchScreenProps) {
  const { t: catalogueT, locale } = useI18n();
  const [skin, setSkin] = useState<SkinManifest | null>(null);
  const layout = useLayoutClass();
  const landscape = useLandscape();
  /** Card art and portraits of the loaded pack for the DOM panels (#79 decision 1). */
  const [skinImage, setSkinImage] = useState<SkinImageUrl | null>(null);
  // texts-v1 §9.1: `term.*` and `card.*` come from the room's pack (Штиль, Записки, «Улов дня»…) once it is loaded.
  const t = useMemo(
    () => withSkinTerms(catalogueT, skinTerms(skin, locale)),
    [catalogueT, skin, locale],
  );
  const reactions = useReactions(session);
  const people = usePeople(session);
  // #95: the room sends no first game flag; this tab remembers the match it created with the preset.
  const firstGame = isFirstGame(sessionStorage, session.matchId);
  useHintAnalytics(session, firstGame);
  const why = useWhy(session, feed, firstGame);
  const [board, setBoard] = useState<{
    app: Application;
    view: BoardView;
    config: Config;
  } | null>(null);
  const view = board?.view ?? null;
  const [toast, setToast] = useState<string | null>(null);
  /** The cell picked on the board (tap): its card shows under the board, the magnifier over it on a phone (M15). */
  const [picked, setPicked] = useState<number | null>(null);
  const [drawn, setDrawn] = useState<DrawnCard | null>(null);
  /** Translator for queue callbacks, which live longer than one render. */
  const text = useRef({ t, locale });
  text.current = { t, locale };
  const seatRef = useRef<number | null>(null);
  seatRef.current = session.welcome?.seat ?? null;
  /** Bank bonus of «Торги на площі» paid to this seat, waiting for its AUCTION_CLOSED. */
  const bonus = useRef<number | null>(null);
  const config = session.welcome?.config ?? null;
  const state = session.state;
  /** Latest server state, read by queue callbacks. */
  const latest = useRef<State | null>(state);
  latest.current = state;
  /** Where the board shows each token while the queue plays. */
  const positions = useRef(new Map<number, number>());

  const onReady = useCallback(
    (app: Application) => {
      if (config !== null) setBoard({ app, view: new BoardView(app, config), config });
    },
    [config],
  );
  useEffect(() => () => view?.destroy(), [view]);
  useEffect(() => setPicked(null), [view]);
  const onScale = useCallback((k: number) => view?.setDisplayScale(k), [view]);
  // Cell names along the shore: the pack's short names in the viewer's language.
  useEffect(() => {
    if (view === null || config === null) return;
    view.setNames(config.board.map((_, i) => skinCellShortName(skin, i, locale) ?? ''));
  }, [view, config, skin, locale]);
  // Issue 112: pawn colours and dice materials the seats wear.
  useEffect(() => {
    view?.setLooks(
      boardLooks(
        appearanceMap(session.appearance, 'seat'),
        playerOfSeat,
        (t) => colors[t] !== undefined,
      ),
    );
  }, [view, session.appearance]);
  const pickCell = useCallback(
    (cell: number | null): void => {
      if (view === null) return;
      view.select(
        cell,
        cell !== null && view.cellsSmall(window.matchMedia?.('(pointer: coarse)').matches ?? false),
      );
      setPicked(cell);
    },
    [view],
  );
  /**
   * Issue 103 decision 7 (WCAG 1.4.13): on desktop a mouse over a cell shows its name next to the pointer. It stays
   * while the pointer is over the board or the tip itself, Esc hides it until the pointer reaches another cell.
   */
  const boardWrap = useRef<HTMLDivElement>(null);
  const [hoverTip, setHoverTip] = useState<{ cell: number; left: number; top: number } | null>(
    null,
  );
  const tipDismissed = useRef<number | null>(null);
  const onBoardHover = useCallback(
    (x: number, y: number, clientX: number, clientY: number): void => {
      const wrap = boardWrap.current;
      const cell =
        view === null || debug.current?.getAttribute('data-motion') === 'busy'
          ? null
          : view.pick(x, y);
      // Esc keeps the tip away until the pointer reaches another cell (a gap between cells does not count).
      if (cell !== null && cell !== tipDismissed.current) tipDismissed.current = null;
      // The picked cell's card already names it.
      if (
        cell === null ||
        wrap === null ||
        cell === tipDismissed.current ||
        cell === view?.selectedCell
      ) {
        setHoverTip((tip) => (tip === null ? tip : null));
        return;
      }
      setHoverTip((tip) => {
        if (tip?.cell === cell) return tip;
        const r = wrap.getBoundingClientRect();
        // Kept inside the board column, which clips (a tip is at most 240 px plus padding).
        const left = Math.max(0, Math.min(clientX - r.left + 12, r.width - 260));
        const top = Math.min(clientY - r.top + 16, r.height - 40);
        return { cell, left, top };
      });
    },
    [view],
  );
  useEffect(() => {
    if (hoverTip === null) return;
    // Capture phase: Esc dismisses only the tip, the board's own Esc (skip, close a picked cell) waits for the next one.
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      tipDismissed.current = hoverTip.cell;
      setHoverTip(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [hoverTip]);
  const onBoardTap = useCallback(
    (x: number, y: number): void => {
      // While something plays, a tap fast-forwards it (issue 88 decision 5); on a still board it picks a cell.
      if (debug.current?.getAttribute('data-motion') === 'busy') {
        skipRef.current?.();
        return;
      }
      if (view === null) return;
      const cell = x < 0 ? null : view.pick(x, y);
      setHoverTip(null);
      pickCell(cell === view.selectedCell ? null : cell);
    },
    [view, pickCell],
  );

  // Z1 (#92): a decision card over the bottom of the board pushes the camera's look into the strip above it.
  const lastInset = useRef(-1);
  const measureInset = useCallback((): void => {
    if (board === null) return;
    const px = coveredBottom(
      board.app.canvas.getBoundingClientRect(),
      [...document.querySelectorAll(BOARD_COVER_SELECTOR)].map((e) => e.getBoundingClientRect()),
      board.app.screen.height,
    );
    if (Math.abs(px - lastInset.current) < 2) return;
    lastInset.current = px;
    board.view.setInset(px);
    queue.current?.wake();
  }, [board]);
  // Cards come and go with the session, so every render measures again (a few rects, no state change).
  useLayoutEffect(measureInset);
  useEffect(() => {
    // Scrolls of any inner list arrive here too (capture): one measure per frame at most.
    let pending = 0;
    const onChange = (): void => {
      if (pending !== 0) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        measureInset();
      });
    };
    window.addEventListener('resize', onChange);
    window.addEventListener('scroll', onChange, true);
    return () => {
      cancelAnimationFrame(pending);
      window.removeEventListener('resize', onChange);
      window.removeEventListener('scroll', onChange, true);
    };
  }, [measureInset]);
  // Dev server only (e2e): where a seat's token and a cell are on the page, and what the board has picked.
  useEffect(() => {
    if (!import.meta.env.DEV || board === null) return;
    const hooks = window as unknown as { __rollisleBoard?: unknown };
    hooks.__rollisleBoard = {
      cellOnPage: (cell: number): { x: number; y: number } | null => {
        const p = board.view.cellOnBoard(cell);
        if (p === null) return null;
        const rect = board.app.canvas.getBoundingClientRect();
        return {
          x: rect.left + (p.x * rect.width) / board.app.screen.width,
          y: rect.top + (p.y * rect.height) / board.app.screen.height,
        };
      },
      magnified: (): boolean => board.view.magnified,
      selectedCell: (): number | null => board.view.selectedCell,
      tokenOnPage: (seat: number): { x: number; y: number } | null => {
        const p = board.view.tokenOnBoard(playerOfSeat(seat));
        if (p === null) return null;
        const rect = board.app.canvas.getBoundingClientRect();
        return {
          x: rect.left + (p.x * rect.width) / board.app.screen.width,
          y: rect.top + (p.y * rect.height) / board.app.screen.height,
        };
      },
    };
    return () => {
      delete hooks.__rollisleBoard;
    };
  }, [board]);

  // Issues 117/119: the pack of the room's skin, the Ukrainian one where this client has none for it.
  const skinUrl = packUrl(session.roomSkin);
  // #79: the diorama layer from a verified skin pack (skin/source.ts: the dev server's own, or a published one).
  useEffect(() => {
    const source = skinSource(skinUrl, __SKIN_DEV_KEY__, import.meta.env.VITE_SKINS_URL);
    if (view === null || source === null) return;
    let cancelled = false;
    let unload: (() => void) | null = null;
    void loadSkin({ ...source, allowDraft: import.meta.env.DEV })
      .then(async (skin) => {
        if (skin === null) return;
        unload = skin.unload;
        if (cancelled) {
          skin.unload();
          return;
        }
        view.attachSkin(skin.manifest, skin.texture);
        setSkin(skin.manifest);
        setSkinImage(() => skin.imageUrl);
        await skin.rest;
        if (!cancelled) view.attachSkin(skin.manifest, skin.texture);
      })
      .catch((e: unknown) => console.error('skin failed to load', e));
    return () => {
      cancelled = true;
      unload?.();
      setSkin(null);
      setSkinImage(null);
    };
  }, [view, skinUrl]);

  const queue = useRef<MotionQueue | null>(null);
  /** Set while a skip flushes the queue: the last state cue among the flushed events (#91 decision 2). */
  const skipping = useRef<{ cue: SfxId | null } | null>(null);
  /** issue 106: live announcements of UX v2 §7.2, paced by the announcer; a repeat gets a trailing space. */
  const [said, setSaid] = useState({ polite: '', assertive: '' });
  /** The match journal (spec §14): spoken lines, toasts and the other events as text, newest first. */
  const [journal, setJournal] = useState<readonly JournalLine[]>([]);
  const log = useCallback((line: string): void => {
    setJournal((j) => [{ id: (j[0]?.id ?? 0) + 1, text: line }, ...j.slice(0, JOURNAL_MAX - 1)]);
  }, []);
  /** A toast of the match itself (not a link or a share result): it goes into the journal too, each one. */
  const showToast = useCallback(
    (line: string): void => {
      setToast(line);
      log(line);
    },
    [log],
  );
  /** Spec 121 decision 7 (13–17 only): a toast after 90 min of play, then a card on the next results. */
  const rest = useBreakReminder(() => showToast(text.current.t('ui.break.text')));
  const announcer = useRef<Announcer | null>(null);
  announcer.current ??= new Announcer({
    now: () => performance.now(),
    schedule: (fn, ms) => void window.setTimeout(fn, ms),
    speak: (level, line) => {
      setSaid((s) => ({ ...s, [level]: s[level] === line ? `${line}\u00a0` : line }));
      log(line);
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
  // F8: at «Твій хід» focus goes to the main action only from the page body or the action bar.
  const myTurn =
    session.state?.status === 'playing' &&
    session.state.turn !== null &&
    session.state.turn.seat === (session.welcome?.seat ?? null);
  useEffect(() => {
    if (!myTurn) return;
    const id = window.setTimeout(() => focusMainOnTurn(document), 0);
    return () => window.clearTimeout(id);
  }, [myTurn]);
  useYourTurnNotice(myTurn, t('ui.a11y.say.yourTurnFree'));
  /** The roll a move belongs to, so «Гліб: 4 і 3, клітинка: 12» is one message. */
  const rolled = useRef<readonly [number, number] | null>(null);
  const timersRef = useRef(session.timers);
  timersRef.current = session.timers;
  const skinRef = useRef(skin);
  skinRef.current = skin;
  const skipRef = useRef<(() => void) | null>(null);
  const motion = useMotionSettings();
  const sound = useSoundSettings();
  useEffect(() => {
    audio().setSettings(sound);
  }, [sound]);
  useEffect(() => {
    audio().setMode(motion.mode);
  }, [motion.mode]);
  const motionRef = useRef(motion);
  motionRef.current = motion;
  /** Test hook: `data-motion` says whether the board is playing (set without a React render). */
  const debug = useRef<HTMLParagraphElement>(null);
  /** Seat whose turn the queue is playing: others' turns play ×0.7 (#88 decision 6). */
  const turnSeat = useRef<number | null>(state?.turn?.seat ?? null);
  const previous = useRef<GameEvent | null>(null);
  const playedRound = useRef<number | null>(null);
  /** The extra round of an extended last round (D162), from its LAST_ROUND event; null when it was not extended. */
  const extraRoundFrom = useRef<number | null>(null);
  useEffect(() => {
    if (board === null) return;
    const { app, view, config } = board;
    const settle = (): void => {
      const s = latest.current;
      if (s === null) return;
      positions.current = tokenPositions(s);
      view.placeTokens(positions.current);
      turnSeat.current = s.turn?.seat ?? null;
      // Settled on someone else's turn (or no turn): the whole board; own turn keeps the zoom while deciding.
      if (s.turn === null || s.turn.seat !== seatRef.current) view.overview();
    };
    const cues: CueContext = {
      me: seatRef.current,
      cashOf: (seat) => latest.current?.seats.find((x) => x.seat === seat)?.cash ?? 0,
      groupComplete: (seat, cell) => {
        const def = config.board[cell];
        const cells = latest.current?.cells;
        if (def?.kind !== 'property' || cells === undefined) return false;
        return config.board.every(
          (d, i) => d.kind !== 'property' || d.group !== def.group || cells[i]?.owner === seat,
        );
      },
    };
    const jump = (): void => {
      // Skip (#88): sounds fade out in 50 ms with the motion.
      audio().stopAll();
      settle();
      view.hideDice();
      view.snapCamera();
    };
    const play = ({ seq, event: e, durationMs }: PlayedEvent): void => {
      const three = threeDoublesText(text.current.t, previous.current, e, seatRef.current);
      if (three !== null) showToast(three);
      // D9: a toast each time the viewer's own role earns it something.
      const earned = latest.current === null ? null : roleGain(e, latest.current, config);
      if (earned !== null && earned.seat === seatRef.current) {
        const { t: tr, locale: loc } = text.current;
        showToast(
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
        extraRoundFrom.current =
          e.payload.endsAfterRound > called ? e.payload.endsAfterRound : null;
      }
      if (e.type === 'TURN_STARTED') {
        turnSeat.current = e.payload.seat;
        view.hideDice();
      }
      if (e.type === 'DICE_ROLLED') rolled.current = e.payload.dice;
      const me = seatRef.current;
      const step = timersRef.current?.deadlines.find((d) => d.seat !== null && d.seat === me);
      announcer.current?.push(
        announcement(e, {
          me,
          t: text.current.t,
          locale: text.current.locale,
          cellName: (cell) =>
            skinCellName(skinRef.current, cell, text.current.locale) ??
            cellName(text.current.t, cell),
          dice: rolled.current,
          stepSec: step === undefined ? null : Math.round(step.msLeft / 1000),
        }),
      );
      const line = journalLine(e, {
        threeDoubles: three !== null,
        t: text.current.t,
        locale: text.current.locale,
        cellName: (cell) =>
          skinCellName(skinRef.current, cell, text.current.locale) ??
          cellName(text.current.t, cell),
      });
      if (line !== null) log(line);
      if (e.type === 'MOVED' || e.type === 'TURN_STARTED') rolled.current = null;
      const sfx = sfxFor(e, { ...cues, me: seatRef.current });
      if (skipping.current === null) for (const id of sfx) audio().play(id);
      else {
        // Skip (#91 decision 2): flushed events stay silent, only the last state cue sounds once the queue is done.
        const last = sfx.filter((id) => STATE_CUES.has(id)).at(-1);
        if (last !== undefined) skipping.current.cue = last;
      }
      const cue = cameraCue(e, seatRef.current);
      if (cue?.kind === 'focus') view.focusToken(playerOfSeat(cue.seat), cue.zoom);
      else if (cue?.kind === 'follow') view.followToken(playerOfSeat(cue.seat), cue.zoom);
      else if (cue?.kind === 'overview') view.overview();
      if (e.type === 'DICE_ROLLED') {
        const [a, b] = e.payload.dice;
        const sum = { a: String(a), b: String(b), sum: String(a + b) };
        view.roll(
          e.payload.dice,
          text.current.t(a === b ? 'ui.dice.double' : 'ui.dice.sum', sum),
          durationMs,
          q.currentMode === 'reduced',
          playerOfSeat(e.payload.seat),
        );
      } else if (e.type === 'MOVED') {
        // #13 (D141): the move right after the card is its spare die; the card's line shows it.
        const { seat: mover, steps } = e.payload;
        setDrawn((d) => withSpareDie(d, seq, mover, steps, config));
        const player = playerOfSeat(e.payload.seat);
        positions.current.set(player, e.payload.to);
        view.hop(
          player,
          e.payload.from,
          e.payload.to,
          durationMs,
          true,
          q.currentMode,
          (index, pan) => audio().play('sfx.hop', { index, pan }),
        );
      } else if (e.type === 'UPGRADE_BUILT' || e.type === 'UPGRADE_SOLD') {
        const to = e.payload.level as 0 | 1 | 2 | 3;
        const from = Math.min(3, Math.max(0, to + (e.type === 'UPGRADE_BUILT' ? -1 : 1)));
        view.changeLevel(e.payload.cell, from as 0 | 1 | 2 | 3, to, durationMs);
      } else if (e.type === 'JAILED') {
        positions.current.set(playerOfSeat(e.payload.seat), jailCell(config));
        view.placeTokens(positions.current);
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
      } else if (e.type === 'TRADE_REJECTED' && e.payload.from === seatRef.current) {
        showToast(
          text.current.t('ui.trade.rejected', { nick: String(playerOfSeat(e.payload.to)) }),
        );
      } else if (e.type === 'TRADE_EXPIRED' && e.payload.from === seatRef.current) {
        showToast(
          text.current.t('ui.toast.timeout.offer', { nick: String(playerOfSeat(e.payload.to)) }),
        );
      } else if (e.type === 'AUCTION_CLOSED') {
        const { t: tr, locale: loc } = text.current;
        const { winner, amount } = e.payload;
        const sellerBonus = bonus.current;
        bonus.current = null;
        showToast(
          winner === null
            ? tr('ui.auction.unsold')
            : sellerBonus !== null
              ? tr('ui.auction.soldBonus', {
                  amount: formatAmount(loc, amount),
                  bonus: formatAmount(loc, sellerBonus),
                })
              : tr('ui.auction.sold', {
                  nick: String(playerOfSeat(winner)),
                  amount: formatAmount(loc, amount),
                }),
        );
      }
    };
    // The PixiJS ticker is the one frame source (ADR 0004): it runs only while the motion queue has something to play.
    const frame = (t: { deltaMS: number }): void => queue.current?.tick(t.deltaMS);
    app.ticker.add(frame);
    const q = new MotionQueue(
      { onPlay: play, onJump: jump, onIdle: settle },
      {
        start: () => {
          // A picked cell and its magnifier would hang over the move; the tap and Esc now belong to the skip.
          if (view.selectedCell !== null) {
            view.select(null);
            setPicked(null);
          }
          // The board moves under a still mouse: the tip would name another cell.
          setHoverTip(null);
          app.ticker.start();
          debug.current?.setAttribute('data-motion', 'busy');
        },
        stop: () => {
          app.ticker.stop();
          app.render();
          debug.current?.setAttribute('data-motion', 'idle');
        },
      },
      {
        mode: motionRef.current.mode,
        factor: () =>
          turnSeat.current !== null && turnSeat.current !== seatRef.current ? OTHERS_FACTOR : 1,
        frame: (dt) => view.frame(dt),
      },
    );
    queue.current = q;
    const skip = (): void => {
      audio().stopAll();
      skipping.current = { cue: null };
      try {
        q.skip();
      } finally {
        const cue = skipping.current.cue;
        skipping.current = null;
        if (cue !== null) audio().play(cue);
      }
    };
    skipRef.current = skip;
    view.setMotion(motionRef.current.mode, motionRef.current.economy);
    jump();
    const unsubscribe = feed((seq, events) => q.push(seq, events));
    // Tap on the board (not a control) or Esc fast-forwards to the final state (#88 decision 5).
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (
        e.target instanceof Element &&
        e.target.closest('[role="dialog"], input, select, textarea')
      )
        return;
      if (view.selectedCell !== null && debug.current?.getAttribute('data-motion') !== 'busy') {
        view.select(null);
        setPicked(null);
        return;
      }
      skip();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      unsubscribe();
      q.dispose();
      queue.current = null;
      skipRef.current = null;
      // BoardCanvas may have destroyed the app already (its cleanup runs first): then there is no ticker left.
      app.ticker?.remove(frame);
      app.ticker?.stop();
    };
  }, [board, feed]);

  // #89: a new mode applies from the next event; the camera and the frame cap follow at once.
  useEffect(() => {
    queue.current?.setMode(motion.mode);
    board?.view.setMotion(motion.mode, motion.economy);
  }, [board, motion.mode, motion.economy]);

  // A welcome comes with a full state (join, rejoin, server restore): queued events of before are stale.
  useEffect(() => {
    queue.current?.reset();
    const s = latest.current;
    turnSeat.current = s?.turn?.seat ?? null;
    const v = board?.view;
    if (v !== undefined) {
      v.hideDice();
      // A full state: the camera jumps to where that state puts it (overview unless it is this seat's turn).
      if (s?.turn?.seat !== seatRef.current) v.overview();
      v.snapCamera();
    }
  }, [session.welcome]);

  useEffect(() => {
    if (view === null || state === null) return;
    view.render(state);
    // With nothing queued (join, rejoin, a state without events) tokens follow the state directly.
    if (queue.current === null || queue.current.isIdle) {
      positions.current = tokenPositions(state);
      view.placeTokens(positions.current);
    }
  }, [view, state]);

  // A drawn card stays ≥ 5 s (ux-spec-v2 §6.6, D16).
  useEffect(() => {
    if (drawn === null) return;
    const id = window.setTimeout(() => setDrawn(null), CARD_MS);
    return () => window.clearTimeout(id);
  }, [drawn]);

  // §4.12 and §4.14 toasts (issue 174). What a notice needs from before it: whether this seat picked a role, and the
  // option the room chose on a card timeout (the step's CARD_RESOLVED arrives just before the notice).
  const pickedRole = useRef(false);
  if (state?.status === 'rolePick' && seatRef.current !== null) {
    const pick = state.rolePick?.picks[seatRef.current as 0 | 1 | 2 | 3 | 4];
    pickedRole.current = pick !== undefined && pick !== null;
  }
  const chosen = useRef<{ readonly seq: number; readonly label: string } | null>(null);
  useEffect(() => {
    if (config === null) return;
    return feed((seq, events) => {
      for (const e of events) {
        const p = e.payload;
        if (e.type !== 'CARD_RESOLVED' || p === undefined || p['seat'] !== seatRef.current)
          continue;
        const option = p['option'];
        const card = p['card'];
        if ((option !== 0 && option !== 1) || typeof card !== 'string') continue;
        const { t: tr, locale: loc } = text.current;
        const round = latest.current?.round ?? 1;
        const label = cardOptionLabel(tr, loc, config, round, card, option, skinRef.current);
        chosen.current = label === null ? null : { seq, label };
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
    const option = chosen.current?.seq === n.seq ? chosen.current.label : null;
    const line = noticeText(text.current.t, n.notice, {
      me: seatRef.current,
      state,
      pickedRole: pickedRole.current,
      cardOption: option,
      skin: skinRef.current,
      locale: text.current.locale,
    });
    if (line !== null) showToast(line);
  }, [session.lastNotice, state]);
  const seenRejection = useRef(session.lastRejection);
  useEffect(() => {
    const r = session.lastRejection;
    if (r === null || r === seenRejection.current) return;
    seenRejection.current = r;
    const line = rejectionText(text.current.t, r.code);
    if (line !== null) showToast(line);
  }, [session.lastRejection]);

  // #67: «Бот-підміна: {nick}» once when the substitute takes another player's seat.
  const seenPresence = useRef(session.presence);
  useEffect(() => {
    const prev = seenPresence.current;
    seenPresence.current = session.presence;
    const seats = newTakeovers(prev, session.presence, seatRef.current);
    const first = seats[0];
    if (first !== undefined)
      showToast(
        text.current.t('ui.toast.botTakeover.others', { nick: String(playerOfSeat(first)) }),
      );
  }, [session.presence]);

  useEffect(() => {
    if (toast === null) return;
    const id = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(id);
  }, [toast]);

  const wakeMotion = useCallback((): boolean => {
    queue.current?.wake();
    return queue.current !== null;
  }, []);
  /**
   * Issue 103 decision 4: zoom buttons, keys and the wheel move the camera. While the motion queue plays it steps the
   * camera; on a still board the camera eases on its own frames, outside the queue, so a picked cell and its card stay
   * and the next tap picks a cell instead of skipping.
   */
  const easing = useRef(false);
  const easeCamera = useCallback((): void => {
    if (board === null || easing.current) return;
    if (debug.current?.getAttribute('data-motion') === 'busy') return;
    const { app, view: v } = board;
    easing.current = true;
    const step = (t: { deltaMS: number }): void => {
      const busy = debug.current?.getAttribute('data-motion') === 'busy';
      if (!busy && v.frame(t.deltaMS)) return;
      easing.current = false;
      app.ticker.remove(step);
      if (!busy) {
        app.ticker.stop();
        app.render();
      }
    };
    app.ticker.add(step);
    app.ticker.start();
  }, [board]);
  const zoomBoard = useCallback(
    (factor: number): void => {
      view?.zoomBy(factor);
      setHoverTip(null);
      easeCamera();
    },
    [view, easeCamera],
  );
  const centreBoard = useCallback((): void => {
    view?.overview();
    setHoverTip(null);
    easeCamera();
  }, [view, easeCamera]);
  useEffect(() => {
    const el = boardWrap.current;
    if (layout !== 'desktop' || el === null) return;
    // Not passive: the wheel zooms the board instead of scrolling its column; Ctrl/Cmd + wheel stays the browser's.
    // A trackpad sends many small deltas: they add up, and one step is taken per 100 px of scroll (a mouse notch).
    let pending = 0;
    const onWheel = (e: WheelEvent): void => {
      if (e.ctrlKey || e.metaKey || e.deltaY === 0) return;
      e.preventDefault();
      pending += e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY : e.deltaY * 40;
      while (Math.abs(pending) >= 100) {
        zoomBoard(pending < 0 ? ZOOM_STEP : 1 / ZOOM_STEP);
        pending -= Math.sign(pending) * 100;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [layout, zoomBoard]);
  /** issue 99 «Покликати друга»: a one-time link to this bot seat, shared or copied. */
  const callFriend = useCallback(
    async (seat: number): Promise<void> => {
      const result = await createCallLink(
        ENDPOINT,
        await TOKENS.get(),
        session.matchId,
        seat,
        location.origin,
      );
      const say = text.current.t;
      if ('refused' in result) {
        setToast(
          say(result.refused === 'notCallable' ? 'ui.call.notCallable' : 'ui.hub.noConnection'),
        );
        return;
      }
      if (typeof navigator.share === 'function') {
        await navigator.share({ url: result.link }).catch(() => {});
        return;
      }
      const copied = await navigator.clipboard?.writeText(result.link).then(
        () => true,
        () => false,
      );
      // Without a clipboard the link itself is the toast, so it can still be copied by hand.
      setToast(
        copied === true ? say('ui.call.copied', { n: String(playerOfSeat(seat)) }) : result.link,
      );
    },
    [session.matchId],
  );
  /** «Реванш разом» (D19): the same share-or-copy as «Покликати друга», a link for the rematch of this match. */
  const rematchTogether = useCallback(async (): Promise<void> => {
    const result = await createRematchLink(
      ENDPOINT,
      await TOKENS.get(),
      session.matchId,
      location.origin,
    );
    const say = text.current.t;
    if ('refused' in result) {
      setToast(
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
    const copied = await navigator.clipboard?.writeText(result.link).then(
      () => true,
      () => false,
    );
    setToast(copied === true ? say('ui.rematchTogether.copied') : result.link);
  }, [session.matchId]);
  const together =
    state !== null &&
    rematchTogetherOpen(
      state,
      presenceBySeat(session.presence),
      session.welcome?.seat ?? null,
      firstGame,
    );
  const zapasLine = zapasBanner(session.timers, session.welcome?.seat ?? null);
  /** Issue 110 decision 9: the person part of a seat's card; a block also mutes the seat's reactions here. */
  const personCard = (seat: number, showName: boolean) => {
    const p = people.bySeat.get(seat);
    if (p === undefined) return null;
    return (
      <PersonActions
        person={p}
        name={personName(p, String(playerOfSeat(seat)))}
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
  const playOnCard = state?.status === 'playing' && session.playOn !== null && (
    <DecisionCard testId="play-on" title={t('ui.playOn.text')}>
      <div className="card-actions">
        <ContextButton onClick={() => onPlayOn?.()}>{t('ui.playOn.continue')}</ContextButton>
      </div>
    </DecisionCard>
  );
  // Children read the skin-aware `t` from context (useI18n), like this component.
  const screen = (
    <main
      className={`screen match ${layout}${sideGrid ? ' side-grid' : ''}${leftHand && (layout === 'phoneLandscape' || layout === 'phonePortrait') ? ' left-hand' : ''}`}
      style={skinGroupVars(skin)}
    >
      {/* Issue 103: on desktop each area is a grid cell; elsewhere the areas are `display: contents`. */}
      <div className="match-area match-area--clock">
        {state !== null && (
          <ClockBar
            session={session}
            state={state}
            extraRound={extraRoundFrom.current !== null && state.round >= extraRoundFrom.current}
          />
        )}
      </div>
      <div className="match-area match-area--players">
        {state !== null && (
          <PlayerPanel
            state={state}
            you={session.welcome?.seat ?? null}
            compact={layout === 'phonePortrait' || layout === 'phoneLandscape'}
            zapas={zapasBySeat(session.timers)}
            presence={presenceBySeat(session.presence)}
            slow={new Set(session.slowSeats)}
            bubbles={reactions.bubbles}
            muted={reactions.muted}
            onToggleMute={reactions.toggleMute}
            callable={callableSeats(
              state,
              presenceBySeat(session.presence),
              session.welcome?.seat ?? null,
              firstGame,
            )}
            onCallFriend={(seat) => void callFriend(seat)}
            {...(together && state?.status === 'playing'
              ? { onRematchTogether: () => void rematchTogether() }
              : {})}
            person={(seat) => personCard(seat, false)}
            appearance={appearanceMap(session.appearance, 'seat')}
          />
        )}
      </div>
      <div className="match-area match-area--board">
        {state !== null && config !== null && (
          <PlanLayer
            state={state}
            config={config}
            you={session.welcome?.seat ?? null}
            timers={session.timers}
            zapas={zapasBySeat(session.timers)}
            skin={skin}
            journal={journal}
            {...(onA11yTempo === undefined ? {} : { onOpen: onA11yTempo })}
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
              nick: String(playerOfSeat(reactions.latest.seat)),
              text: reactionText(reactions.latest.id, t),
            })}
        </p>
        {state?.status === 'playing' &&
          botPlaysForMe(session.presence, session.welcome?.seat ?? null) && (
            <p className="banner bot-plays" role="status">
              <button type="button" data-testid="im-back" onClick={onImBack}>
                {t('ui.banner.botPlays')}
              </button>
            </p>
          )}
        {state?.status === 'playing' && zapasLine !== null && (
          <p className="banner" role="status" data-testid="zapas-banner">
            {t(zapasLine.key, { sec: zapasLine.sec })}
          </p>
        )}
        {state?.status === 'finished' && config !== null && (
          <Results
            state={state}
            config={config}
            you={session.welcome?.seat ?? null}
            onLeave={onLeave}
            wake={wakeMotion}
            mode={motion.mode}
            rematch={session.rematch}
            {...(onRematch === undefined ? {} : { onRematch })}
            person={(seat) => personCard(seat, true)}
            aside={
              <>
                {rest.card && <BreakCard onOk={rest.ackCard} />}
                <PushAsk withFriend={people.withFriend} />
              </>
            }
            league={session.leaguePoints}
            roleGain={session.roleGain}
            appearance={appearanceMap(session.appearance, 'seat')}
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
        {!sidePanel && playOnCard}
        {board === null && <LoadingBoard />}
        <div
          className="board-wrap"
          ref={boardWrap}
          onPointerLeave={() => {
            tipDismissed.current = null;
            setHoverTip(null);
          }}
        >
          <BoardCanvas
            onReady={onReady}
            onTap={onBoardTap}
            onScale={onScale}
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
                setHoverTip(null);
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
          {picked !== null && state !== null && config !== null && (
            <CellCard
              state={state}
              config={config}
              cell={picked}
              skin={skin}
              you={session.welcome?.seat ?? null}
              atTop={view?.cardAtTop(picked) ?? false}
            />
          )}
        </div>
      </div>
      <div className="match-area match-area--panel">
        {/* Issue 103 decision 3, 104 decision 1: every decision card is in the panel, beside the board. */}
        {sidePanel && playOnCard}
        <CardPanel session={session} send={send} drawn={drawn} skin={skin} />
        <AuctionCard session={session} send={send} skin={skin} />
        <ActionBar session={session} send={send} skin={skin} firstGame={firstGame} />
        <TradePanel
          session={session}
          send={send}
          skin={skin}
          beside={
            onReact !== undefined && canReact(state, session.welcome?.seat ?? null) ? (
              <ReactionPicker onReact={onReact} />
            ) : null
          }
        />
        <HintCard session={session} />
        {session.calledIn &&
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
          )}
        <MatchSheet
          state={state}
          config={config}
          me={session.welcome?.seat ?? null}
          journal={journal}
        >
          <ManagePanel
            session={session}
            send={send}
            onLeave={onLeave}
            skin={skin}
            recommend={firstGame}
          />
          <MotionSettings />
          <SoundSettings />
          <HowToPlay config={config} />
        </MatchSheet>
        <p className="toast" role="status" data-testid="toast">
          {toast}
        </p>
        <p
          ref={debug}
          className="debug"
          data-motion="idle"
          data-testid="match"
          data-seat={session.welcome?.seat ?? 'spectator'}
          data-seq={state?.seq ?? ''}
          aria-hidden="true"
        />
      </div>
    </main>
  );
  return (
    <TranslateProvider t={t}>
      <SkinArtProvider imageUrl={skinImage}>{screen}</SkinArtProvider>
    </TranslateProvider>
  );
}
