/**
 * The board's side of the match screen (island fix plan I-0b): the PixiJS view and its lifetime, the motion queue
 * that plays domain events on it (#50, #88), the camera's inset under decision cards (Z1, #92), taps, hover tips,
 * zoom and the wheel (issue 103). The screen keeps the text side of each event (toasts, journal, announcements,
 * drawn cards) and passes it in as `onEvent`; everything here only moves the board, the camera and the sound.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Application } from 'pixi.js';
import { audio } from '../audio/engine.ts';
import { hapticFor, islandCue, sfxFor, viewerCue, type CueContext } from '../audio/cues.ts';
import { STATE_CUES, type AnySfxId } from '../audio/ids.ts';
import type { DroppedEvent, GameEvent, PlayedEvent } from '../events/eventQueue.ts';
import type { LayoutClass } from '../layout/layoutClass.ts';
import { cameraCue } from '../motion/cues.ts';
import { isCardMove } from '../motion/durations.ts';
import { NO_SAFE_AREA, type SafeArea } from '../motion/camera.ts';
import { MotionQueue } from '../motion/queue.ts';
import type { MotionSettings } from '../motion/settings.ts';
import { OTHERS_FACTOR, TIMING } from '../motion/timing.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { BoardView } from './boardView.ts';
import { loadPieces } from './pieces.ts';
import { cellNumbers } from './chips.ts';
import { GestureTracker, isSlowDoubleTap, type GestureIntent, type PickTap } from './gestures.ts';
import type { Highlights } from './highlights.ts';
import { labelMode, onLabelMode } from './labelMode.ts';
import { nameFontsInstalled } from './labels.ts';
import { BOARD_COVER_SELECTOR, coveredBottom } from './inset.ts';
import { jailCell, playerOfSeat, tokenPositions, type Config, type State } from './model.ts';
import { ZOOM_STEP } from './ZoomControls.tsx';
import type { WireEvent } from '@rollisle/protocol';

/** The seat an event is about when it plays a seat's own move (a roll, a move, «Затримка»), else null. */
export function actingSeat(e: GameEvent): number | null {
  if (e.type === 'DICE_ROLLED' || e.type === 'MOVED' || e.type === 'JAILED') return e.payload.seat;
  return null;
}

/** Island audit M6: the buzz of a tap on a cell (navigator.vibrate). */
const TAP_HAPTIC_MS = 10;

/** A page point in canvas px, or null outside the canvas (or before it has a size). */
function canvasPoint(
  app: Application,
  clientX: number,
  clientY: number,
): { x: number; y: number } | null {
  const box = app.canvas.getBoundingClientRect();
  if (box.width === 0) return null;
  const k = app.screen.width / box.width;
  const [x, y] = [(clientX - box.left) * k, (clientY - box.top) * k];
  return x < 0 || y < 0 || x > app.screen.width || y > app.screen.height ? null : { x, y };
}

/** Feed of `events` messages from the room connection. */
export type EventFeed = (
  listener: (seq: number, events: readonly WireEvent[]) => void,
) => () => void;

export interface Board {
  readonly app: Application;
  readonly view: BoardView;
  readonly config: Config;
}

export interface HoverTip {
  readonly cell: number;
  readonly left: number;
  readonly top: number;
}

export interface BoardEventsOptions {
  readonly config: Config | null;
  readonly state: State | null;
  readonly feed: EventFeed;
  /** A new welcome comes with a full state: queued events of before are stale. */
  readonly welcome: unknown;
  readonly layout: LayoutClass;
  readonly motion: MotionSettings;
  /** The board lies in the sea, which is heard under the match; false for a skin in the sky (З551). */
  readonly sea?: boolean;
  /** The viewer's seat (null for a spectator), read when an event plays. */
  readonly seatRef: RefObject<number | null>;
  /** Latest server state, read by queue callbacks. */
  readonly latest: RefObject<State | null>;
  /** The screen's side of a played event, called before the board moves for it. */
  readonly onEvent: (played: PlayedEvent) => void;
  /**
   * The queue dropped events without playing them (a jump after falling behind, a welcome's full state): the screen's
   * own turn cues follow `latest` again (UI redesign G2). `dropped`: the events a jump skipped, in order (empty for a
   * full state); the screen writes their journal lines (UI re-audit r9 M2, З426).
   */
  readonly onResync?: (dropped: readonly DroppedEvent[]) => void;
  /** The line under the dice: «Дубль!» or their sum, in the viewer's language. */
  readonly diceLabel: (dice: readonly [number, number]) => string;
  /**
   * Redesign G1 (island plan O1): where coins paid to `seat` land instead of its token, in viewport px like
   * `clientX`/`clientY` and `getBoundingClientRect` (its money in the HUD); null or absent = the token. Read when a
   * payment starts playing.
   */
  readonly coinTarget?: (seat: number) => { readonly x: number; readonly y: number } | null;
  /**
   * Coins of a payment to `seat` (null = the bank) have landed: a HUD counter may tick now. Also called at once when
   * nothing flies («Без анімацій», a skip), so every played MONEY event lands at most once; payments cut off by a full
   * state (welcome) do not land. A pulse only: the money shown always comes from the server state.
   */
  readonly onCoinsLanded?: (seat: number | null, amount: number) => void;
  /**
   * Redesign G1: a payment from `seat` starts playing (its coins leave now), so a HUD counter may tick down with it.
   * Called for every played MONEY event with a payer, skip included.
   */
  readonly onCoinsPaid?: (seat: number, amount: number) => void;
  /** Redesign G1: the motion queue starts (true) or ends (false) playing; at false the board shows the newest state. */
  readonly onBusy?: (busy: boolean) => void;
  /**
   * Re-audit r3 (i3 M1): events came to play (true) or the last of them has played its slot (false). Earlier than the
   * end of `onBusy`: the arrival outline, dust, bank coins and the camera still play after it.
   */
  readonly onEvents?: (playing: boolean) => void;
  /**
   * Island plan I-M7: the plaza badge of a lasting global event, the pack's `card.N.badge` in the viewer's language;
   * null or absent = no badge.
   */
  readonly globalBadge?: (cardId: string) => string | null;
}

export interface BoardEvents {
  readonly board: Board | null;
  readonly view: BoardView | null;
  /** For `BoardCanvas`. */
  readonly onReady: (app: Application) => void;
  readonly onScale: (cssPerCanvasPx: number) => void;
  readonly onResize: (width: number, height: number, resolution: number) => void;
  readonly onBoardTap: (x: number, y: number) => void;
  readonly onBoardHover: (x: number, y: number, clientX: number, clientY: number) => void;
  /** The pointer left the board: the tip goes, and a dismissed one may come back. */
  readonly onBoardLeave: () => void;
  /** The board column (tips are placed in it, the wheel zooms over it). */
  readonly boardWrap: RefObject<HTMLDivElement | null>;
  /** Test hook element: its `data-motion` says whether the board is playing (set without a React render). */
  readonly debug: RefObject<HTMLParagraphElement | null>;
  /** The cell picked on the board (tap): its card shows over the board or in the card slot, the camera comes to it (I-G3). */
  readonly picked: number | null;
  /** Puts the picked cell's card away (its close button or a swipe, I-G3), like a tap on the water. */
  readonly closePicked: () => void;
  /** Picks a cell as a tap on it would (island plan I-A2: a holdings row; I-A3: the «План» list). */
  readonly pickCell: (cell: number | null) => void;
  /** Island plan I-A3: outlines a cell under «План» focus and brings the camera (null: back to the picked one). */
  readonly previewCell: (cell: number | null) => void;
  readonly hoverTip: HoverTip | null;
  readonly hideTip: () => void;
  readonly zoomBoard: (factor: number) => void;
  readonly centreBoard: () => void;
  /** Whether the camera is zoomed in (or heading there): «Центрувати» shows on the phone then (round 2 plan H15). */
  readonly zoomedIn: boolean;
  /** Wakes the motion queue; false when there is none yet. */
  readonly wakeMotion: () => boolean;
  /** Where a seat's token stands on the page (viewport px), or null without a board or token (round 2 fix H17). */
  readonly tokenOnPage: (seat: number) => { readonly x: number; readonly y: number } | null;
  /**
   * Island plan I-R3, for the match layout (redesign M1): CSS px along each edge of the board canvas that the HUD, the
   * dock or a side panel covers for good. The camera fits the overview and centres every look in the rest.
   */
  readonly setSafeArea: (cssPx: SafeArea, snap?: boolean) => void;
  /** Island plan I-A1: the cells an action can take now, over a dimmed rest (null clears); kept across a new board. */
  readonly setHighlights: (h: Highlights | null) => void;
}

/**
 * Island plan I-M7, audit 3 M7: on a finished match the camera goes to the winner (`result.ranking[0]`); the first
 * time with the finale's rings, afterwards only the camera. False while the match is not finished.
 */
function showFinale(view: BoardView, s: State, shown: { current: boolean }): boolean {
  if (s.status !== 'finished') {
    shown.current = false;
    return false;
  }
  const winner = s.result?.ranking[0];
  const player = winner === undefined ? null : playerOfSeat(winner);
  if (!shown.current) {
    shown.current = true;
    view.finale(player);
  } else if (player !== null) view.focusToken(player);
  else view.overview();
  return true;
}

/** Page controls that stand over the board's names (re-audit r2 i2 L6). */
const LABEL_BLOCKER_SELECTOR = '[data-testid=zoom-buttons], [data-testid=zoom-controls]';

export function useBoardEvents({
  config,
  state,
  feed,
  welcome,
  layout,
  motion,
  sea = true,
  seatRef,
  latest,
  onEvent,
  onResync,
  diceLabel,
  coinTarget,
  onCoinsLanded,
  onCoinsPaid,
  onBusy,
  onEvents,
  globalBadge,
}: BoardEventsOptions): BoardEvents {
  const [board, setBoard] = useState<Board | null>(null);
  const view = board?.view ?? null;
  const [picked, setPicked] = useState<number | null>(null);
  /** The picked cell at once (a «План» blur right after Enter must not read the render before). */
  const pickedNow = useRef<number | null>(null);
  /** Where the board shows each token while the queue plays. */
  const positions = useRef(new Map<number, number>());
  /** Players whose leaving has played (a surrender's BANKRUPT does not melt the token again). */
  const gone = useRef(new Set<number>());
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  const onResyncRef = useRef(onResync);
  onResyncRef.current = onResync;
  const diceLabelRef = useRef(diceLabel);
  diceLabelRef.current = diceLabel;
  const motionRef = useRef(motion);
  motionRef.current = motion;
  const coinTargetRef = useRef(coinTarget);
  coinTargetRef.current = coinTarget;
  const onCoinsLandedRef = useRef(onCoinsLanded);
  onCoinsLandedRef.current = onCoinsLanded;
  const onCoinsPaidRef = useRef(onCoinsPaid);
  onCoinsPaidRef.current = onCoinsPaid;
  const onBusyRef = useRef(onBusy);
  onBusyRef.current = onBusy;
  const onEventsRef = useRef(onEvents);
  onEventsRef.current = onEvents;
  const debug = useRef<HTMLParagraphElement>(null);

  const onReady = useCallback(
    (app: Application) => {
      if (config !== null) setBoard({ app, view: new BoardView(app, config), config });
    },
    [config],
  );
  useEffect(() => () => view?.destroy(), [view]);
  useEffect(() => {
    // The view ignores pictures that arrive after it is gone.
    if (view !== null)
      void loadPieces().then((pieces) => {
        if (pieces !== null) view.attachPieces(pieces);
      });
  }, [view]);
  useEffect(() => {
    pickedNow.current = null;
    setPicked(null);
  }, [view]);
  const onScale = useCallback((k: number) => view?.setDisplayScale(k), [view]);

  /** Runs the camera's frames on a still board; set below, once they exist. */
  const easeRef = useRef<(() => void) | null>(null);
  const pickCell = useCallback(
    (cell: number | null): void => {
      if (view === null) return;
      view.select(cell);
      // Island plan I-G3 (D169 changed): no magnifier; the camera comes to a cell too small to see, centred between the
      // HUD and the dock (safe area; its card in the slot over the dock is under that centre on a phone held upright),
      // and goes back to the whole board when the card is put away.
      // While the board plays, the turn's camera keeps the token in view (I-G4: the pick only marks the cell).
      const busy = debug.current?.getAttribute('data-motion') === 'busy';
      const moved =
        !busy &&
        (cell === null
          ? view.releaseFocus()
          : view.focusCell(cell, window.matchMedia?.('(pointer: coarse)').matches ?? false));
      if (moved) easeRef.current?.();
      pickedNow.current = cell;
      setPicked(cell);
    },
    [view],
  );
  const closePicked = useCallback((): void => pickCell(null), [pickCell]);
  /**
   * Island plan I-A3: keyboard focus on a «План» cell outlines it and brings the camera, without its card; null goes
   * back to the picked cell (or the whole board).
   */
  const previewCell = useCallback(
    (cell: number | null): void => {
      if (view === null) return;
      const target = cell ?? pickedNow.current;
      view.select(target);
      if (debug.current?.getAttribute('data-motion') === 'busy') return;
      const moved = target === null ? view.releaseFocus() : view.focusCell(target, false);
      if (moved) easeRef.current?.();
    },
    [view],
  );
  /**
   * Issue 103 decision 7 (WCAG 1.4.13): on desktop a mouse over a cell shows its name next to the pointer. It stays
   * while the pointer is over the board or the tip itself, Esc hides it until the pointer reaches another cell.
   */
  const boardWrap = useRef<HTMLDivElement>(null);
  // Island plan I-V2: the board's column shows the canvas's own open water (a pack brings its own).
  useEffect(() => {
    if (view === null) return;
    view.onWater((css) => boardWrap.current?.style.setProperty('--board-water', css));
    return () => view.onWater(null);
  }, [view]);
  const [hoverTip, setHoverTip] = useState<HoverTip | null>(null);
  // Read by the Esc listener below: a key pressed right after the tip shows finds it even before effects run (a live
  // board keeps the main thread busy with frames, island plan I-M5). Cleared at once where the tip is put away.
  const shownTip = useRef<HoverTip | null>(null);
  const tipDismissed = useRef<number | null>(null);
  const onBoardHover = useCallback(
    (x: number, y: number, clientX: number, clientY: number): void => {
      const wrap = boardWrap.current;
      const cell =
        view === null || debug.current?.getAttribute('data-motion') === 'busy'
          ? null
          : view.pick(x, y);
      // Re-audit r2 island 2 L2: a cell under the mouse can be clicked, a zoomed board can be dragged.
      const slot = wrap?.querySelector<HTMLElement>('[data-testid=board-slot]');
      if (slot !== null && slot !== undefined && slot.style.cursor !== 'grabbing') {
        slot.style.cursor = cell !== null ? 'pointer' : view?.zoomedIn === true ? 'grab' : '';
      }
      // Esc keeps the tip away until the pointer reaches another cell (a gap between cells does not count).
      if (cell !== null && cell !== tipDismissed.current) tipDismissed.current = null;
      // The picked cell's card already names it.
      if (
        cell === null ||
        wrap === null ||
        cell === tipDismissed.current ||
        cell === view?.selectedCell
      ) {
        shownTip.current = null;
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
  const hideTip = useCallback((): void => {
    shownTip.current = null;
    setHoverTip(null);
  }, []);
  const onBoardLeave = useCallback((): void => {
    tipDismissed.current = null;
    shownTip.current = null;
    setHoverTip(null);
  }, []);
  shownTip.current = hoverTip;
  useEffect(() => {
    // Capture phase: Esc dismisses only the tip, the board's own Esc (skip, close a picked cell) waits for the next one.
    const onKey = (e: KeyboardEvent): void => {
      const tip = shownTip.current;
      if (tip === null || e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      tipDismissed.current = tip.cell;
      shownTip.current = null;
      setHoverTip(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  const skipRef = useRef<(() => void) | null>(null);
  /** Tap feedback on a newly picked cell; set below, once the camera's own frames exist. */
  const tapFeedbackRef = useRef<((cell: number) => void) | null>(null);
  /** The cell the last tap picked and when, for a slow double tap (re-audit r6 i2 L3). */
  const tapPicked = useRef<PickTap | null>(null);
  /** The kind of the last press on the board: a mouse's two clicks stay pick and close. */
  const lastPointer = useRef('mouse');
  const onBoardTap = useCallback(
    (x: number, y: number): void => {
      if (view === null) return;
      const cell = x < 0 ? null : view.pick(x, y);
      // Re-audit r6 i2 L3: a double tap slower than the gesture's 300 ms came as two taps, and the second closed the
      // card the first had opened. A second tap of a finger on the cell just picked, or on the same spot of a board
      // that has begun to move to it, keeps it.
      const now = performance.now();
      const css = view.cssPerCanvasPx;
      const at = { x: x * css, y: y * css };
      const picked = tapPicked.current;
      if (
        lastPointer.current === 'touch' &&
        x >= 0 &&
        picked !== null &&
        picked.cell === view.selectedCell &&
        isSlowDoubleTap(picked, { cell, t: now, at }, view.leftForPick)
      ) {
        tapPicked.current = null;
        return;
      }
      // Island plan I-G4 (audit H6): a tap on a cell always picks it, also while the board plays (others' turns are
      // when players look around); a tap on water or the plaza fast-forwards what plays (issue 88 decision 5).
      if (cell === null && debug.current?.getAttribute('data-motion') === 'busy') {
        tapPicked.current = null;
        skipRef.current?.();
        return;
      }
      setHoverTip(null);
      const next = cell === view.selectedCell ? null : cell;
      tapPicked.current = next === null ? null : { cell: next, t: now, at };
      pickCell(next);
      if (next !== null) tapFeedbackRef.current?.(next);
    },
    [view, pickCell],
  );

  const queue = useRef<MotionQueue | null>(null);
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
    // Re-audit r6 i2 M1/L1: `data-motion` stays idle while the camera eases outside the queue; tests that tap a cell
    // wait for `data-camera="still"` as well.
    debug.current?.setAttribute('data-camera', 'moving');
    const step = (t: { deltaMS: number }): void => {
      const busy = debug.current?.getAttribute('data-motion') === 'busy';
      if (!busy && v.frame(t.deltaMS)) return;
      easing.current = false;
      debug.current?.setAttribute('data-camera', 'still');
      app.ticker.remove(step);
      if (!busy) {
        app.ticker.stop();
        app.render();
        v.freeTexturePool();
      }
    };
    app.ticker.add(step);
    app.ticker.start();
  }, [board]);
  easeRef.current = easeCamera;
  /** The safe area as the page last gave it, in CSS px; board px follow the canvas's CSS size. */
  const safeCss = useRef<SafeArea>(NO_SAFE_AREA);
  // Z1 (#92): a decision card over the bottom of the board pushes the camera's look into the strip above it.
  const lastInset = useRef(-1);
  const measureInset = useCallback((): void => {
    if (board === null) return;
    // Re-audit r2 island 2 M6: held sideways the canvas runs under the right column, and a card there is beside the
    // island, not over it. Only the part between the side bands counts as the board.
    const rect = board.app.canvas.getBoundingClientRect();
    const safe = safeCss.current;
    const px = coveredBottom(
      {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left + safe.left,
        right: rect.right - safe.right,
      },
      [...document.querySelectorAll(BOARD_COVER_SELECTOR)].map((e) => e.getBoundingClientRect()),
      board.app.screen.height,
    );
    // -1 (nothing applied yet, or a resize rescaled the camera's inset) always applies, 0 included.
    if (lastInset.current >= 0 && Math.abs(px - lastInset.current) < 2) return;
    lastInset.current = px;
    board.view.setInset(px);
    // As with the safe area: on a still board the camera eases on its own frames. Waking an idle queue would mark the
    // board busy, and hand the next Esc or tap on the water to the skip instead of the picked cell.
    if (debug.current?.getAttribute('data-motion') === 'busy') queue.current?.wake();
    else easeCamera();
  }, [board, easeCamera]);
  const applySafeArea = useCallback((): boolean => {
    if (board === null) return false;
    const css = board.app.canvas.getBoundingClientRect().width;
    if (css <= 0) return false;
    const k = board.app.screen.width / css;
    const a = safeCss.current;
    board.view.setSafeArea({
      top: a.top * k,
      right: a.right * k,
      bottom: a.bottom * k,
      left: a.left * k,
    });
    return true;
  }, [board]);
  /** Re-audit r2 i2 L6: the zoom buttons over the board, in canvas px, for the names to keep off. */
  const measureLabelBlockers = useCallback((): void => {
    if (board === null) return;
    const rect = board.app.canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const k = board.app.screen.width / rect.width;
    const rects = [...document.querySelectorAll(LABEL_BLOCKER_SELECTOR)]
      .map((el) => el.getBoundingClientRect())
      .filter(
        (b) =>
          b.width > 0 &&
          b.right > rect.left &&
          b.left < rect.right &&
          b.bottom > rect.top &&
          b.top < rect.bottom,
      )
      .map((b) => ({
        x: (b.left - rect.left) * k,
        y: (b.top - rect.top) * k,
        w: b.width * k,
        h: b.height * k,
      }));
    board.view.setLabelBlockers(rects);
  }, [board]);
  const onResize = useCallback(
    (width: number, height: number, resolution: number): void => {
      if (board === null) return;
      // The safe area first: a new size lays the board out and snaps the camera to it.
      applySafeArea();
      board.view.resize(width, height, resolution);
      if (safeCss.current !== NO_SAFE_AREA) {
        // Board px per CSS px may change without a new board size: the camera snaps to the converted safe area.
        board.view.snapCamera();
        if (!board.app.ticker.started) board.app.render();
      }
      // The card inset is in board px of the old height: measured again.
      lastInset.current = -1;
      measureInset();
      measureLabelBlockers();
    },
    [board, measureInset, applySafeArea, measureLabelBlockers],
  );
  // Cards come and go with the session, so every render measures again (a few rects, no state change).
  useLayoutEffect(measureInset);
  useLayoutEffect(measureLabelBlockers);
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
  const tokenOnPage = useCallback(
    (seat: number): { x: number; y: number } | null => {
      if (board === null) return null;
      const p = board.view.tokenOnBoard(playerOfSeat(seat));
      if (p === null) return null;
      const rect = board.app.canvas.getBoundingClientRect();
      if (rect.width === 0) return null;
      return {
        x: rect.left + (p.x * rect.width) / board.app.screen.width,
        y: rect.top + (p.y * rect.height) / board.app.screen.height,
      };
    },
    [board],
  );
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
      /** Where a cell's building stands on the page (null without one): it must follow its tile on a resize. */
      buildingOnPage: (cell: number): { x: number; y: number } | null => {
        const p = board.view.buildingOnBoard(cell);
        if (p === null) return null;
        const rect = board.app.canvas.getBoundingClientRect();
        return {
          x: rect.left + (p.x * rect.width) / board.app.screen.width,
          y: rect.top + (p.y * rect.height) / board.app.screen.height,
        };
      },
      /** Re-audit r2 u4 H4: a die's size on the page, CSS px. */
      diceCss: (): number => board.view.diceCss,
      /** A cell step on the page in CSS px, and whether the names show in full (round 2 plan H13). */
      cellStep: (): number => board.view.cellStepCss,
      namesBig: (): boolean => board.view.namesBig,
      /** Re-audit r2 i4 M2: the names' bitmap fonts installed now. */
      nameFonts: (): string[] => nameFontsInstalled(),
      /** The zoom the camera is at or heading to (1 = the whole board). */
      zoom: (): number => board.view.zoom,
      selectedCell: (): number | null => board.view.selectedCell,
      /** Island plan I-A1: what the board highlights, or null. */
      highlighted: (): Highlights | null => board.view.highlighted,
      /** Island plan I-A2: the cells with a landing or rent mark. */
      marked: (): number[] => board.view.marked,
      /** Re-audit r2 H19: the board's own power step and whether the island lives now. */
      power: (): { step: number; life: boolean } => board.view.powerState,
      /** Turns the board's own step down off or on (a test that needs life whatever the headless GL does). */
      autoPower: (on: boolean): void => board.view.setAutoPower(on),
      /** The cell a tap at a page point would pick, or null (water, the plaza, off the canvas). */
      cellAtPage: (x: number, y: number): number | null => {
        const p = canvasPoint(board.app, x, y);
        return p === null ? null : board.view.pick(p.x, p.y);
      },
      tokenOnPage,
    };
    return () => {
      delete hooks.__rollisleBoard;
    };
  }, [board, tokenOnPage]);

  /** Set while a skip flushes the queue: the last state cue among the flushed events (#91 decision 2). */
  const skipping = useRef<{ cue: AnySfxId | null } | null>(null);
  /** Seat of the standing auction bid, for «перебили» (sound audit M5). */
  const lastBidder = useRef<number | null>(null);
  /** Seat whose turn the queue is playing: others' turns play ×0.7 (#88 decision 6). */
  const turnSeat = useRef<number | null>(state?.turn?.seat ?? null);
  /** The last TURN_STARTED the queue played: a state that has not caught up with it does not take the turn back. */
  const playedTurn = useRef<{ readonly seat: number; readonly turnId: number } | null>(null);
  /** The event played last: a MOVED right after a CARD_RESOLVED is a card move (durations.ts). */
  const prevPlayed = useRef<GameEvent | null>(null);
  /** Island plan I-M7: the finale of this finished match has played (its rings show once). */
  const finaleShown = useRef(false);
  useEffect(() => {
    if (board === null) return;
    const { app, view, config } = board;
    const settle = (): void => {
      onEventsRef.current?.(false);
      const s = latest.current;
      if (s === null) return;
      positions.current = tokenPositions(s);
      view.placeTokens(positions.current);
      // Island plan I-M1: a flag held down for a purchase that never played (a state without its event) goes up.
      view.releaseFlags();
      // Re-audit r5 i3 M1: TURN_STARTED may play before its state arrives; the older state keeps the played turn.
      const played = playedTurn.current;
      turnSeat.current =
        s.turn !== null && played !== null && played.turnId > s.turn.turnId
          ? played.seat
          : (s.turn?.seat ?? null);
      // Island plan I-M7: a finished match stays on its winner, behind the results. Played here, once the tokens
      // stand where the state puts them (MATCH_ENDED itself has no slot, and the state may come after it).
      if (showFinale(view, s, finaleShown)) return;
      // Settled on someone else's turn (or no turn): the whole board; own turn keeps the zoom while deciding.
      if (s.turn === null || turnSeat.current !== seatRef.current) view.autoOverview();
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
    const jump = (dropped: readonly DroppedEvent[]): void => {
      prevPlayed.current = null;
      // Skip (#88): sounds fade out in 50 ms with the motion.
      audio().stopAll();
      view.clearEffects();
      view.clearMarks();
      settle();
      view.hideDice();
      view.snapCamera();
      // The dropped events held TURN_STARTED: the turn is the state's now.
      const seat = latest.current?.turn?.seat ?? null;
      turnSeat.current = seat;
      view.setActivePlayer(seat === null ? null : playerOfSeat(seat));
      onResyncRef.current?.(dropped);
    };
    /** The viewer is still in the match (sound audit r2 M4: only then is an auction opening its own). */
    const inMatch = (): boolean =>
      latest.current?.seats.find((x) => x.seat === seatRef.current)?.status === 'active';
    const play = (played: PlayedEvent): void => {
      const before = prevPlayed.current;
      prevPlayed.current = played.event;
      onEventRef.current(played);
      const { event: e, durationMs } = played;
      if (e.type === 'TURN_STARTED') {
        turnSeat.current = e.payload.seat;
        playedTurn.current = { seat: e.payload.seat, turnId: e.payload.turnId };
        // Spec D28: a manual camera lasts until the viewer's own turn.
        if (e.payload.seat === seatRef.current) view.releaseManualCamera();
        view.setActivePlayer(playerOfSeat(e.payload.seat));
        view.hideDice();
        // Island plan I-A2: the last turn's landing and rent marks go with it.
        view.clearMarks();
      }
      const sfx = sfxFor(e, { ...cues, me: seatRef.current });
      if (skipping.current === null) {
        // Sound audit M2 (D317): others' dice sit 6 dB under the viewer's own; a double and every state cue stay.
        const othersRoll =
          e.type === 'DICE_ROLLED' &&
          seatRef.current !== null &&
          e.payload.seat !== seatRef.current;
        for (const id of sfx) {
          const cue = islandCue(id, e, seatRef.current);
          if (othersRoll && id === 'sfx.dice') audio().play(cue, { others: true });
          else audio().play(cue);
        }
        // Sound audit M4/M5 (D318): the viewer's bank money, trades, debt, «Затримка», last round, outbid.
        const extra = viewerCue(e, seatRef.current, lastBidder.current, inMatch());
        if (extra !== null) audio().play(extra);
        // Redesign G1: the viewer's own purchase and rent buzz in the hand.
        const buzz = hapticFor(e, seatRef.current);
        if (buzz !== null) audio().haptic(buzz);
      } else {
        // Skip (#91 decision 2): flushed events stay silent, only the last state cue sounds once the queue is done.
        const last = sfx.filter((id) => STATE_CUES.has(id)).at(-1);
        if (last !== undefined) skipping.current.cue = islandCue(last, e, seatRef.current);
        // Sound audit M5: the viewer's own moments are state cues too, and count as the last one.
        const extra = viewerCue(e, seatRef.current, lastBidder.current, inMatch());
        if (extra !== null) skipping.current.cue = extra;
      }
      if (e.type === 'AUCTION_OPENED' || e.type === 'AUCTION_CLOSED') lastBidder.current = null;
      else if (e.type === 'BID_PLACED') lastBidder.current = e.payload.seat;
      const cue = cameraCue(e, seatRef.current);
      if (cue?.kind === 'focus') view.focusToken(playerOfSeat(cue.seat), cue.zoom);
      else if (cue?.kind === 'follow') view.followToken(playerOfSeat(cue.seat), cue.zoom);
      // Re-audit r4 i2 M1: an own build comes into view on the own turn only (§13: others' turns never zoom).
      else if (cue?.kind === 'cell' && turnSeat.current === seatRef.current)
        view.focusBuilt(cue.cell, cue.zoom);
      else if (cue?.kind === 'overview') view.autoOverview();
      if (e.type === 'DICE_ROLLED') {
        view.roll(
          e.payload.dice,
          diceLabelRef.current(e.payload.dice),
          durationMs,
          q.currentMode === 'reduced',
          playerOfSeat(e.payload.seat),
          played.seq,
        );
      } else if (e.type === 'MOVED') {
        const player = playerOfSeat(e.payload.seat);
        // Sound audit M2 (D317): 1533 hops a match, three quarters of them others': theirs 6 dB under the viewer's own.
        const others = seatRef.current !== null && e.payload.seat !== seatRef.current;
        positions.current.set(player, e.payload.to);
        // Island plan I-A2: with no time to hop (no animations) the landing mark comes at once; else when it lands.
        if (durationMs === 0 && skipping.current === null) view.markLanding(e.payload.to, player);
        // Island plan I-M4: the dice go once the token has landed (and the sum has had its time).
        view.hideDice(durationMs);
        // Island plan I-M7: a card sends the token in one leap, not along the board.
        if (isCardMove(before, e)) view.leap(player, e.payload.to, durationMs);
        else
          view.hop(
            player,
            e.payload.from,
            e.payload.to,
            durationMs,
            true,
            q.currentMode,
            (index, pan) => {
              // A skip ends the hop with progress(1), which fires every call it jumps over: stay silent (#91 decision 2).
              if (skipping.current === null) audio().play('sfx.hop', { index, pan, others });
            },
            // Island plan I-M8: a dull thock when the token lands, from where it lands.
            (pan) => {
              if (skipping.current === null) audio().play('sfx.island.land', { pan, others });
            },
          );
      } else if (e.type === 'UPGRADE_BUILT' || e.type === 'UPGRADE_SOLD') {
        const to = e.payload.level as 0 | 1 | 2 | 3;
        const from = Math.min(3, Math.max(0, to + (e.type === 'UPGRADE_BUILT' ? -1 : 1)));
        view.changeLevel(e.payload.cell, from as 0 | 1 | 2 | 3, to, durationMs);
      } else if (e.type === 'JAILED') {
        const player = playerOfSeat(e.payload.seat);
        positions.current.set(player, jailCell(config));
        // Island plan I-M7: the token leaps to «Затримка»; the cell's other tokens make room when the queue settles.
        if (durationMs > 0) view.leap(player, jailCell(config), durationMs);
        else view.placeTokens(positions.current);
      } else if (e.type === 'MORTGAGED' || e.type === 'REDEEMED') {
        if (skipping.current === null) view.mortgageChanged(e.payload.cell, e.type === 'MORTGAGED');
      } else if (e.type === 'ROLES_RESOLVED') {
        view.dropTokens(durationMs);
      } else if (e.type === 'GLOBAL_DRAWN') {
        if (skipping.current === null) view.globalWave();
      } else if (e.type === 'MONEY') {
        // Island plan I-M1: payments between players fill their slot; the bank's have none and fly over what follows.
        const { from, to, amount } = e.payload;
        if (from !== null) onCoinsPaidRef.current?.(from, amount);
        // The building the rent is for hops once as the payer pays (island plan I-M3): the payer stands on it.
        if (e.payload.cause === 'rent' && from !== null && skipping.current === null) {
          const cell = positions.current.get(playerOfSeat(from));
          if (cell !== undefined) {
            view.bounce(cell);
            // Island plan I-A2: the cell the rent was just paid for stays marked in honey until the next turn.
            view.markRent(cell);
          }
        }
        const budget =
          skipping.current !== null ? 0 : durationMs > 0 ? durationMs : TIMING[q.currentMode].rent;
        view.payMoney(
          from === null ? null : playerOfSeat(from),
          to === null ? null : playerOfSeat(to),
          amount,
          budget,
          () => onCoinsLandedRef.current?.(to, amount),
        );
      } else if (e.type === 'PROPERTY_BOUGHT' || e.type === 'AUCTION_CLOSED') {
        const seat = e.type === 'PROPERTY_BOUGHT' ? e.payload.seat : e.payload.winner;
        if (seat === null || skipping.current !== null) return;
        const cell = e.payload.cell;
        const def = config.board[cell];
        const group =
          def?.kind === 'property' && cues.groupComplete(seat, cell)
            ? config.board.flatMap((d, i) =>
                d.kind === 'property' && d.group === def.group ? [i] : [],
              )
            : [];
        view.propertyTaken(cell, playerOfSeat(seat), group);
      } else if (e.type === 'TRADE_ACCEPTED') {
        // Island plan I-M1: the cells that changed hands lower their old flags, the new ones go up after.
        if (skipping.current === null) view.lowerFlags();
      } else if (e.type === 'BANKRUPT' || e.type === 'SURRENDERED') {
        if (skipping.current === null) view.lowerFlags();
        const player = playerOfSeat(e.payload.seat);
        positions.current.delete(player);
        // Re-audit island 3 L4: a surrender is followed by its BANKRUPT; the token melts once.
        if (gone.current.has(player)) return;
        gone.current.add(player);
        view.playerLeft(player, durationMs);
      }
    };
    // The PixiJS ticker is the one frame source (ADR 0004): it runs only while the motion queue has something to play.
    const frame = (t: { deltaMS: number }): void => queue.current?.tick(t.deltaMS);
    app.ticker.add(frame);
    const q = new MotionQueue(
      { onPlay: play, onJump: jump, onIdle: settle },
      {
        start: () => {
          // Island plan I-G4: the picked cell and its card stay through the move. Esc now belongs to the skip.
          // The board moves under a still mouse: the tip would name another cell.
          setHoverTip(null);
          app.ticker.start();
          debug.current?.setAttribute('data-motion', 'busy');
          onBusyRef.current?.(true);
        },
        stop: () => {
          app.ticker.stop();
          app.render();
          view.freeTexturePool();
          debug.current?.setAttribute('data-motion', 'idle');
          // Events that never got a slot (none parsed) end with the frames.
          onEventsRef.current?.(false);
          onBusyRef.current?.(false);
        },
      },
      {
        mode: motionRef.current.mode,
        factor: (e) => {
          // Re-audit island 3 L1: an event that names its seat (a roll, a move, a jump to «Затримка») plays at the
          // speed of that seat, so the viewer's own roll never takes ×0.7 from a turn seat that is not caught up.
          const seat = actingSeat(e) ?? turnSeat.current;
          return seat !== null && seat !== seatRef.current ? OTHERS_FACTOR : 1;
        },
        frame: (dt) => view.frame(dt),
      },
    );
    queue.current = q;
    view.setCoinTarget((player) => {
      const target = coinTargetRef.current;
      const seat = latest.current?.seats.find((x) => playerOfSeat(x.seat) === player)?.seat;
      // Re-audit r2 island 3 M1: only coins paid to me fly into my cash in the HUD; anyone else's go to their token.
      if (seat === undefined || seat !== seatRef.current) return null;
      const p = target === undefined ? null : target(seat);
      if (p === null) return null;
      // Page CSS px to canvas px, as `cellOnPage` the other way.
      const rect = app.canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      return {
        x: ((p.x - rect.left) * app.screen.width) / rect.width,
        y: ((p.y - rect.top) * app.screen.height) / rect.height,
      };
    });
    const skip = (): void => {
      audio().stopAll();
      skipping.current = { cue: null };
      try {
        q.skip();
        view.clearEffects();
      } finally {
        const cue = skipping.current.cue;
        skipping.current = null;
        if (cue !== null) audio().play(cue);
      }
    };
    skipRef.current = skip;
    view.setMotion(motionRef.current.mode, motionRef.current.economy);
    // Island plan I-M5: a match's island lives while the board is still; re-audit r2 H19: and steps down on its own
    // on a device that cannot keep up.
    view.setLife(true);
    view.setAutoPower(true);
    jump([]);
    const unsubscribe = feed((seq, events) => {
      if (events.length > 0) onEventsRef.current?.(true);
      q.push(seq, events);
    });
    // A tap on water or the plaza, or Esc, fast-forwards to the final state (#88 decision 5, island plan I-G4).
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (
        e.target instanceof Element &&
        e.target.closest('[role="dialog"], input, select, textarea')
      )
        return;
      if (view.selectedCell !== null && debug.current?.getAttribute('data-motion') !== 'busy') {
        pickCell(null);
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
      // The queue goes without resting: what waited for the board (round 2 fix C1) must not wait for it any more.
      // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
      debug.current?.setAttribute('data-motion', 'idle');
      onEventsRef.current?.(false);
      onBusyRef.current?.(false);
      skipRef.current = null;
      // BoardCanvas may have destroyed the app already (its cleanup runs first): then there is no ticker left.
      app.ticker?.remove(frame);
      app.ticker?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [board, feed, pickCell]);

  // Re-audit r2 H19: the island rests while the page under a modal or the results goes `inert` (ui/overlay/layers.ts,
  // Results): nothing of it shows or answers then.
  useEffect(() => {
    if (board === null) return;
    const canvas = board.app.canvas;
    const check = (): void => board.view.setCovered('page', canvas.closest('[inert]') !== null);
    check();
    const watch = new MutationObserver(check);
    watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['inert'] });
    return () => watch.disconnect();
  }, [board]);

  // Island plan I-M8: the sea under a match, quiet on the music bus; silent while the tab is hidden.
  useEffect(() => {
    if (board === null || !sea) return;
    const follow = (): void => audio().setSea(document.visibilityState === 'visible');
    follow();
    document.addEventListener('visibilitychange', follow);
    return () => {
      document.removeEventListener('visibilitychange', follow);
      audio().setSea(false);
    };
  }, [board, sea]);

  // #89: a new mode applies from the next event; the camera and the frame cap follow at once.
  useEffect(() => {
    queue.current?.setMode(motion.mode);
    board?.view.setMotion(motion.mode, motion.economy);
  }, [board, motion.mode, motion.economy]);

  // A welcome comes with a full state (join, rejoin, server restore): queued events of before are stale.
  useEffect(() => {
    queue.current?.reset();
    prevPlayed.current = null;
    playedTurn.current = null;
    // A full state may bring back a player whose leaving has played (a replay going back, З790).
    gone.current.clear();
    const s = latest.current;
    // Back from the end, the winner is still to come; a rejoin on the results does not play them again.
    if (s !== null && s.status !== 'finished') finaleShown.current = false;
    turnSeat.current = s?.turn?.seat ?? null;
    const v = board?.view;
    if (v !== undefined) {
      v.setActivePlayer(s?.turn == null ? null : playerOfSeat(s.turn.seat));
      v.hideDice();
      // The full state already holds the money: in-flight payments do not land again.
      v.clearEffects(false);
      // A full state: the camera jumps to where that state puts it (overview unless it is this seat's turn).
      // A finished match: the state effect below puts the camera on the winner.
      if (s?.status !== 'finished' && s?.turn?.seat !== seatRef.current) v.autoOverview();
      // D28: a full state on the viewer's own turn (its TURN_STARTED will not play) gives the camera back.
      else if (s?.turn?.seat === seatRef.current) v.releaseManualCamera();
      v.snapCamera();
    }
    onResyncRef.current?.([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [welcome]);

  // Plan I-L2: the labels' density follows the toggle next to the camera buttons.
  useEffect(() => {
    if (view === null) return;
    view.setLabelMode(labelMode());
    return onLabelMode((m) => view.setLabelMode(m));
  }, [view]);

  const { locale } = useI18n();
  useEffect(() => {
    if (board === null || state === null) return;
    const view = board.view;
    view.setViewer(seatRef.current === null ? null : playerOfSeat(seatRef.current));
    view.render(state);
    // The turn as the board plays it (the state is already ahead while the queue still hops the last move), island
    // plan I-M2: the ring and the breathing move on with TURN_STARTED, not before.
    const seat = state.turn === null ? null : (turnSeat.current ?? state.turn.seat);
    view.setActivePlayer(seat === null ? null : playerOfSeat(seat));
    // Prices of free cells and rents of others' cells, in the viewer's number format (plan I-L2).
    view.setChips(
      cellNumbers(state, board.config, seatRef.current).map((n) =>
        n === null ? null : { text: formatAmount(locale, n.amount), rent: n.rent },
      ),
    );
    // With nothing queued (join, rejoin, a state without events) tokens follow the state directly.
    if (queue.current === null || queue.current.isIdle) {
      positions.current = tokenPositions(state);
      view.placeTokens(positions.current);
      // Nothing will play a purchase for this state: its new flags stand up now.
      view.releaseFlags();
    }
    // The finished state came after the queue had settled (MATCH_ENDED first): the finale plays now, on frames of its
    // own (re-audit r5 i3 L4: no queue runs the ticker here, and the results wait for the finale). Re-audit r6 i3 M1:
    // also while the camera still eases to the overview that settle started; settle will not run again for it.
    if (
      (queue.current === null || queue.current.eventsSettled) &&
      !finaleShown.current &&
      state.status === 'finished'
    ) {
      // Settle placed the tokens of the state before this one (a bankrupt's token may still stand).
      positions.current = tokenPositions(state);
      view.placeTokens(positions.current);
      if (showFinale(view, state, finaleShown)) easeRef.current?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [board, state, locale]);
  // Island plan I-M7: the lasting global event's badge on the plaza, while it lasts.
  const globalCard = state?.globalEvent?.cardId ?? null;
  // Re-audit r5 i3 L9: the page passes a new `globalBadge` on every render; the board hears of the label only when it
  // changes (another card, language or skin).
  const badgeLabel =
    globalCard === null || globalBadge === undefined ? null : globalBadge(globalCard);
  useEffect(() => {
    board?.view.setGlobalBadge(badgeLabel);
  }, [board, badgeLabel]);

  const wakeMotion = useCallback((): boolean => {
    queue.current?.wake();
    return queue.current !== null;
  }, []);
  // Island audit M6: a picked cell answers the tap with a hop, a quiet click and a 10 ms buzz.
  useEffect(() => {
    tapFeedbackRef.current = (cell: number): void => {
      if (view?.bounce(cell) === true) easeCamera();
      audio().play('sfx.ui.tap');
      audio().haptic(TAP_HAPTIC_MS);
    };
    return () => {
      tapFeedbackRef.current = null;
    };
  }, [view, easeCamera]);
  const zoomBoard = useCallback(
    (factor: number): void => {
      view?.zoomBy(factor);
      setHoverTip(null);
      easeCamera();
    },
    [view, easeCamera],
  );
  const highlights = useRef<Highlights | null>(null);
  const setHighlights = useCallback(
    (h: Highlights | null): void => {
      highlights.current = h;
      view?.setHighlights(h);
    },
    [view],
  );
  // A new board (a resize to another layout, a skin) starts clean: give it what the panels asked for.
  useEffect(() => {
    if (highlights.current !== null) view?.setHighlights(highlights.current);
  }, [view]);
  const setSafeArea = useCallback(
    (cssPx: SafeArea, snap = false): void => {
      const a = safeCss.current;
      if (
        a.top === cssPx.top &&
        a.right === cssPx.right &&
        a.bottom === cssPx.bottom &&
        a.left === cssPx.left
      )
        return;
      safeCss.current = cssPx;
      if (!applySafeArea()) return;
      // Re-audit r6 i2 M1: the role pick has just closed; the island stands in its place before «Кинути» takes taps.
      if (snap) {
        board?.view.snapCamera();
        return;
      }
      // While the queue plays it steps the camera; on a still board the camera eases on its own frames, so a picked
      // cell and its card stay (waking an idle queue would start it and drop them).
      if (debug.current?.getAttribute('data-motion') === 'busy') queue.current?.wake();
      else easeCamera();
    },
    [applySafeArea, easeCamera, board],
  );
  // A new view starts without one: the page's last safe area applies to it too.
  useEffect(() => {
    if (safeCss.current !== NO_SAFE_AREA && applySafeArea()) board?.view.snapCamera();
  }, [board, applySafeArea]);
  const [zoomedIn, setZoomedIn] = useState(false);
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
      // Island audit H4: about the cursor where it is over the canvas, else around the look as the buttons do.
      const at = board === null ? null : canvasPoint(board.app, e.clientX, e.clientY);
      while (Math.abs(pending) >= 100) {
        const factor = pending < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
        if (at === null || board === null) zoomBoard(factor);
        else {
          board.view.zoomAt(factor, at.x, at.y, false);
          setHoverTip(null);
          easeCamera();
        }
        pending -= Math.sign(pending) * 100;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [layout, zoomBoard, board, easeCamera]);
  /**
   * Island plan I-G1 (audit C1, H4): a drag pans the board, two fingers pinch it about their midpoint, a double tap
   * zooms in on its point or back out. A tap stays the slot's click (it picks a cell or skips); a click that ends a
   * drag or a double tap is swallowed. While the board plays, the camera belongs to the motion.
   */
  useEffect(() => {
    const el = boardWrap.current;
    if (board === null || el === null) return;
    const { app, view: v } = board;
    const tracker = new GestureTracker();
    let swallowClick = false;
    const slotOf = (t: EventTarget | null): HTMLElement | null =>
      t instanceof Element ? t.closest<HTMLElement>('[data-testid=board-slot]') : null;
    // At the overview a vertical drag still scrolls the page; zoomed in, every drag is the board's (pinch always is).
    const syncTouch = (): void => {
      const slot = el.querySelector<HTMLElement>('[data-testid=board-slot]');
      if (slot !== null) slot.style.touchAction = v.zoomedIn ? 'none' : 'pan-y';
      setZoomedIn(v.zoomedIn);
    };
    const apply = (intents: readonly GestureIntent[]): void => {
      if (intents.length === 0 || debug.current?.getAttribute('data-motion') === 'busy') return;
      const box = app.canvas.getBoundingClientRect();
      if (box.width === 0) return;
      const k = app.screen.width / box.width;
      for (const i of intents) {
        if (i.kind === 'pan') v.panBy(i.dx * k, i.dy * k);
        else if (i.kind === 'zoom') {
          v.zoomAt(i.factor, (i.x - box.left) * k, (i.y - box.top) * k, true);
        } else if (i.kind === 'doubleTap') {
          v.doubleTapAt((i.x - box.left) * k, (i.y - box.top) * k, tapPicked.current !== null);
          easeCamera();
        }
      }
      setHoverTip(null);
    };
    v.onZoomedChange = syncTouch;
    const onDown = (e: PointerEvent): void => {
      // Re-audit r3 island 2 H1: a touch drag ends without a click, so its swallow flag waited for the next click
      // anywhere in the wrap («−», «Центрувати», a card button) and ate it. Any new press starts clean.
      swallowClick = false;
      if (slotOf(e.target) === null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      lastPointer.current = e.pointerType;
      // A first finger: pointers still held from before lost their pointerup (unmount mid-touch, a stopped event).
      if (e.isPrimary) tracker.reset();
      tracker.down(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    /** Re-audit r2 island 2 L2: «grabbing» while the mouse drags the board; the next hover sets it again. */
    const dragCursor = (on: boolean): void => {
      const slot = el.querySelector<HTMLElement>('[data-testid=board-slot]');
      if (slot === null) return;
      if (on) slot.style.cursor = 'grabbing';
      else if (slot.style.cursor === 'grabbing') slot.style.cursor = '';
    };
    const onMove = (e: PointerEvent): void => {
      apply(tracker.move(e.pointerId, { x: e.clientX, y: e.clientY }));
      if (e.pointerType === 'mouse' && tracker.dragging) dragCursor(true);
    };
    const onUp = (e: PointerEvent): void => {
      // Re-audit r3 island 2 H1: a release that did not start on the board (a tap on «−», «Центрувати», a card
      // button) is not a gesture; the last drag's flag must not swallow its click.
      if (!tracker.has(e.pointerId)) return;
      // A mouse has the wheel and the buttons: two quick clicks stay two clicks (pick, then close the card again).
      const intents = tracker
        .up(e.pointerId, { x: e.clientX, y: e.clientY }, e.timeStamp)
        .filter((i) => i.kind !== 'doubleTap' || e.pointerType !== 'mouse');
      // While the board plays the gesture did nothing, so its click stays a tap (it skips).
      const busy = debug.current?.getAttribute('data-motion') === 'busy';
      if (!busy && (tracker.dragging || intents.some((i) => i.kind === 'doubleTap'))) {
        swallowClick = true;
      }
      apply(intents.filter((i) => i.kind !== 'tap'));
      dragCursor(false);
      syncTouch();
    };
    const onCancel = (e: PointerEvent): void => {
      tracker.cancel(e.pointerId);
      dragCursor(false);
      syncTouch();
    };
    const onClick = (e: MouseEvent): void => {
      // Only the board's own click ends a gesture; a key press on a button in the wrap has no press before it.
      if (!swallowClick || slotOf(e.target) === null) return;
      swallowClick = false;
      e.stopPropagation();
      e.preventDefault();
    };
    syncTouch();
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    // Capture: before the slot's own click handler.
    el.addEventListener('click', onClick, true);
    return () => {
      if (v.onZoomedChange === syncTouch) v.onZoomedChange = null;
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      el.removeEventListener('click', onClick, true);
    };
  }, [board, easeCamera]);

  return {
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
  };
}
