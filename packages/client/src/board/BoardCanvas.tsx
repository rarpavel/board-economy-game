/**
 * Slot of the PixiJS board. The canvas is hidden from assistive technology: the «План» DOM layer next to it carries
 * the board for screen readers and the keyboard (ADR 0007). `BoardView` draws the island on it.
 */
import { useEffect, useRef, useState } from 'react';
import type { Application } from 'pixi.js';
import { watchLostContext } from '../app/lostContext.ts';
import { colorNumber } from '../design/tokens.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Button } from '../ui/index.ts';
import { layoutClass } from '../layout/layoutClass.ts';
import { onPowerStep } from './autoPower.ts';
import { createBoardApp, fittedResolution, lowPowerHere } from './pixiApp.ts';
import { wirePowerAnalytics } from './powerAnalytics.ts';
import { reloadPage } from '../app/retryImport.ts';
import { matchSurvivesReload } from '../app/storage.ts';

/** Canvas px; CSS scales the canvas to the slot, so the dice and marks keep their share of it (`sizes.ts`). */
const WIDTH = 600;
/** The island is about 1.6 times wider than tall: a wide screen takes it as is. */
const HEIGHT = 390;
/** A phone in portrait has the height to spare: more water around the island, which a zoomed camera uses. */
const HEIGHT_PORTRAIT = 500;
const PORTRAIT_MAX_WIDTH = 519;
/** A resize settles for this long before the board is laid out or cached again (island plan I-R1). */
const RESIZE_SETTLE_MS = 150;

/**
 * CSS px per canvas px of the board column on desktop (issue 103 decision 2: players 240 or 200, panel
 * clamp(360, 28vw, 440), four 16 px gaps and paddings) and on a tablet (issue 105 decision 3: sideways players 168,
 * panel 320, four 12 px gaps; upright the whole width less the page padding); 1 elsewhere, where the canvas is at
 * most 600 px wide.
 */
export function desktopBoardScale(width: number, height: number): number {
  const layout = layoutClass({ width, height });
  if (layout === 'tablet') {
    const column = width > height ? width - 168 - 320 - 4 * 12 : width - 2 * 16;
    return Math.max(1, column / WIDTH);
  }
  if (layout !== 'desktop') return 1;
  const players = width < 1280 ? 200 : 240;
  const panel = Math.min(440, Math.max(360, width * 0.28));
  return Math.max(1, (width - players - panel - 4 * 16) / WIDTH);
}

/** Canvas height for a viewport `width` CSS px wide. */
export function boardHeight(width: number): number {
  return width <= PORTRAIT_MAX_WIDTH ? HEIGHT_PORTRAIT : HEIGHT;
}

/**
 * Bounds of a `fill` canvas height in canvas px: a sliver or a very tall slot keeps a sane board. The lower one lets a
 * phone held sideways (up to 2.5:1, M4a) keep the slot's aspect instead of stretching the island.
 */
const FILL_MIN = 240;
const FILL_MAX = 1600;

/**
 * The full-screen slot stretches the canvas to itself (CSS 100 %), so its backing store may go below one px per canvas
 * px: on a 360 pt phone at DPR 1 the tall canvas is drawn at the screen's own 360 px wide, not 600 (2.6 times fewer
 * pixels than at 1, which a software renderer could not keep up with).
 */
export const FILL_MIN_RESOLUTION = 0.5;

/**
 * Canvas height of a board that fills its slot (UI redesign M1: the match is the island under the HUD and the dock):
 * the slot's aspect at the fixed canvas width, so the canvas covers the slot without stretching.
 */
export function fillHeight(slotWidth: number, slotHeight: number): number {
  if (slotWidth <= 0 || slotHeight <= 0) return HEIGHT_PORTRAIT;
  return Math.round(Math.min(FILL_MAX, Math.max(FILL_MIN, (WIDTH * slotHeight) / slotWidth)));
}

/**
 * Compat audit r1 M1: a lost WebGL context that does not come back leaves only water. After this long without
 * `webglcontextrestored` the board offers a reload (the match lives on the server); a later restore takes it away.
 */
export const LOST_GIVE_UP_MS = 8000;

/** This browser can make a WebGL context (a fresh canvas, so the board's own state does not matter). */
function webglAvailable(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') ?? probe.getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

export interface BoardCanvasProps {
  readonly onReady?: (app: Application) => void;
  /**
   * A tap on the board itself (not on a control), at a point in canvas px (−1, −1 before the canvas is there): skips
   * the playing motion (#88), or picks a cell.
   */
  readonly onTap?: (x: number, y: number) => void;
  /** CSS px that one canvas px takes, at first and whenever the slot changes size. */
  readonly onScale?: (cssPerCanvasPx: number) => void;
  /**
   * Island plan I-R1: the canvas size in canvas px and its resolution (backing px per canvas px), at first and
   * once a change of the slot, the window (a phone turned) or the device pixel ratio has settled.
   */
  readonly onResize?: (width: number, height: number, resolution: number) => void;
  /** A mouse over the board (issue 103 decision 7): the point in canvas px and in the page (client px). */
  readonly onHover?: (x: number, y: number, clientX: number, clientY: number) => void;
  /**
   * The canvas covers the whole slot (UI redesign M1, phone portrait): its height follows the slot's aspect and the
   * page stretches it to the slot, instead of a fixed 600×390 or 600×500 board scaled to the width.
   */
  readonly fill?: boolean;
}

export function BoardCanvas({
  onReady,
  onTap,
  onScale,
  onResize,
  onHover,
  fill = false,
}: BoardCanvasProps) {
  /** Read by the effects without making them run again: the page sets it once per layout. */
  const filled = useRef(fill);
  filled.current = fill;
  const { t } = useI18n();
  const [gone, setGone] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const el = host.current;
    if (el === null || typeof ResizeObserver === 'undefined') return;
    if (onScale === undefined && onResize === undefined) return;
    // Settles on animation frames: board/ keeps no timers of its own (diorama.test.ts).
    let frame = 0;
    let due = 0;
    const wait = (now: number): void => {
      if (now < due) {
        frame = requestAnimationFrame(wait);
        return;
      }
      frame = 0;
      fit();
    };
    const fit = (): void => {
      const w = canvas.current?.getBoundingClientRect().width ?? 0;
      if (w <= 0) return;
      const slot = el.getBoundingClientRect();
      if (filled.current) {
        const h = fillHeight(slot.width, slot.height);
        const res = fittedResolution(
          slot.width / WIDTH,
          window.devicePixelRatio,
          lowPowerHere(),
          WIDTH,
          h,
          FILL_MIN_RESOLUTION,
        );
        onResize?.(WIDTH, h, res);
        return;
      }
      const height = boardHeight(window.innerWidth);
      // Where a page sizes the canvas from its own backing size within a fixed cell (`width: auto` up to the cell), the
      // canvas may show smaller than the cell allows: sized for the cell, so it can grow back. Elsewhere the slot's
      // height follows the canvas and this is the canvas width itself. (Phone and side grid now use `fill`.)
      const css = Math.max(w, Math.min(slot.width, (slot.height * WIDTH) / height));
      onResize?.(
        WIDTH,
        height,
        fittedResolution(css / WIDTH, window.devicePixelRatio, lowPowerHere(), WIDTH, height),
      );
    };
    const measure = (): void => {
      const w = canvas.current?.getBoundingClientRect().width ?? 0;
      if (w > 0) onScale?.(w / WIDTH);
      due = performance.now() + RESIZE_SETTLE_MS;
      if (frame === 0) frame = requestAnimationFrame(wait);
    };
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    // The canvas too: its CSS size may follow its backing size, which a resize changes.
    if (canvas.current !== null) watch.observe(canvas.current);
    // A phone turned sideways changes the canvas height even where the slot keeps its width.
    window.addEventListener('resize', measure);
    // The device pixel ratio changes with the browser zoom or a move to another screen.
    let dpr: MediaQueryList | null = null;
    const watchDpr = (): void => {
      dpr?.removeEventListener('change', onDpr);
      dpr = window.matchMedia?.(`(resolution: ${window.devicePixelRatio}dppx)`) ?? null;
      dpr?.addEventListener('change', onDpr);
    };
    const onDpr = (): void => {
      watchDpr();
      measure();
    };
    watchDpr();
    // Re-audit r2 H19: the board stepped down on its own (autoPower.ts): fitted again at the low-power resolution.
    const unwatchPower = onPowerStep(measure);
    // Re-audit r3 i4 M2: what a match's board decides about its quality goes to analytics.
    wirePowerAnalytics();
    const w = canvas.current?.getBoundingClientRect().width ?? 0;
    if (w > 0) onScale?.(w / WIDTH);
    // At first (a new view) at once: the board starts at its fitted size.
    fit();
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', measure);
      dpr?.removeEventListener('change', onDpr);
      unwatchPower();
      cancelAnimationFrame(frame);
    };
  }, [onScale, onResize]);

  useEffect(() => {
    let app: Application | null = null;
    let cancelled = false;
    const slot = host.current?.getBoundingClientRect();
    const fillAt =
      filled.current && slot !== undefined && slot.width > 0 && slot.height > 0 ? slot : null;
    const height =
      fillAt !== null ? fillHeight(fillAt.width, fillAt.height) : boardHeight(window.innerWidth);
    let unwatchContext: (() => void) | null = null;
    void createBoardApp({
      width: WIDTH,
      height,
      background: colorNumber('island-water'),
      displayScale: desktopBoardScale(window.innerWidth, window.innerHeight),
      // Re-audit r5 i4 L7: a board filling its slot starts at the resolution its first fit gives, not over the budget.
      ...(fillAt === null
        ? {}
        : {
            resolution: fittedResolution(
              fillAt.width / WIDTH,
              window.devicePixelRatio,
              lowPowerHere(),
              WIDTH,
              height,
              FILL_MIN_RESOLUTION,
            ),
          }),
    }).then(
      (created) => {
        if (cancelled) {
          created.destroy(true);
          return;
        }
        app = created;
        canvas.current = created.canvas;
        host.current?.append(created.canvas);
        unwatchContext = watchLostContext(created.canvas, LOST_GIVE_UP_MS, setGone);
        onReady?.(created);
      },
      (e: unknown) => {
        console.error('board canvas failed', e);
        // Compat audit r2 N3: the renderer's code did not load (one failed request), so only the background showed and
        // the player moved blind. A reload brings the board back; without WebGL at all it would not, so no card there.
        if (!cancelled && webglAvailable()) setGone(true);
      },
    );
    return () => {
      cancelled = true;
      unwatchContext?.();
      setGone(false);
      canvas.current = null;
      app?.destroy(true);
      app = null;
    };
  }, [onReady]);

  return (
    <>
      <div
        ref={host}
        className={fill ? 'board-slot fill' : 'board-slot'}
        aria-hidden="true"
        data-testid="board-slot"
        onPointerMove={(e) => {
          if (onHover === undefined || e.pointerType !== 'mouse') return;
          const box = canvas.current?.getBoundingClientRect();
          if (box === undefined || box.width === 0) return;
          const k = WIDTH / box.width;
          onHover((e.clientX - box.left) * k, (e.clientY - box.top) * k, e.clientX, e.clientY);
        }}
        onClick={(e) => {
          const box = canvas.current?.getBoundingClientRect();
          if (box === undefined || box.width === 0) {
            onTap?.(-1, -1);
            return;
          }
          const k = WIDTH / box.width;
          onTap?.((e.clientX - box.left) * k, (e.clientY - box.top) * k);
        }}
      />
      {gone && (
        <div className="board-lost" role="alert" data-testid="board-lost">
          {/* Compat audit r2 M4: no promise of the match when the reload cannot bring it back. */}
          <p>{matchSurvivesReload() ? t('ui.crash.text') : t('ui.crash.title')}</p>
          <Button onClick={() => void reloadPage()}>{t('ui.crash.reload')}</Button>
        </div>
      )}
    </>
  );
}
