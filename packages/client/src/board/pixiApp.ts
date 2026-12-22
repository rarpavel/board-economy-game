/**
 * PixiJS setup shared by every board view. Applies ADR 0007 F2: PixiJS's own AccessibilitySystem is removed, because
 * the DOM «План» layer is the only accessible view of the board. The EventSystem goes too: taps reach the board
 * through the DOM (BoardCanvas), never through PixiJS pointer events.
 */
// Loads every browser extension now instead of lazily inside app.init(), so the one below can be removed.
import 'pixi.js/browser';
import {
  AccessibilitySystem,
  Application,
  CanvasRenderer,
  EventSystem,
  Ticker,
  UPDATE_PRIORITY,
  WebGLRenderer,
  WebGPURenderer,
  extensions,
} from 'pixi.js';
import { powerStep } from './autoPower.ts';

let unusedSystemsRemoved = false;

function removeUnusedPixiSystems(): void {
  if (unusedSystemsRemoved) return;
  // extensions.remove() only drops what a loaded renderer has registered, so the renderers must be loaded first.
  for (const renderer of [WebGLRenderer, WebGPURenderer, CanvasRenderer]) {
    if (typeof renderer !== 'function') throw new Error('PixiJS renderer module not loaded');
  }
  extensions.remove(AccessibilitySystem, EventSystem);
  unusedSystemsRemoved = true;
}

/**
 * PixiJS's Ticker.system runs its own requestAnimationFrame loop for the renderer's scheduler (texture and resource
 * GC), 60 times a second even on a still board (island audit 4, M1). It is stopped here and stepped on the board's
 * own frames instead, so the board's ticker stays the one frame source (ADR 0004): whatever starts `app.ticker` (the
 * motion queue, the camera, a future idle animation) also runs the scheduler, and an idle board requests no frames.
 * GC then runs only while something draws, which is the only time there is anything new to collect.
 */
function stepSystemTickerOnBoardFrames(app: Application): void {
  const system = Ticker.system;
  system.autoStart = false;
  system.stop();
  app.ticker.add(() => system.update(performance.now()), undefined, UPDATE_PRIORITY.UTILITY);
}

export interface BoardAppOptions {
  readonly width: number;
  readonly height: number;
  readonly background: number;
  /**
   * CSS px per canvas px the board is expected to show at (issue 103: the desktop board column is wider than the
   * 600 px canvas). Raises the backing store so a stretched board stays sharp; the DPR ≤ 2 cap still holds.
   */
  readonly displayScale?: number;
  /**
   * Re-audit r5 i4 L7: the backing px per canvas px the board starts at, where the page knows its fitted one already
   * (`fittedResolution`); else the device's (`boardResolution`). Canvas MSAA still follows the device's, as before.
   */
  readonly resolution?: number;
}

/**
 * #79 decision 3: a weak device (≤ 4 cores and ≤ 2 GB, where the browser tells) starts in low power. The bench and
 * the board may also switch to it when the first 5 s show a p95 frame over 20 ms.
 */
export function isLowPowerDevice(nav: {
  hardwareConcurrency?: number;
  deviceMemory?: number;
}): boolean {
  return (
    nav.hardwareConcurrency !== undefined &&
    nav.hardwareConcurrency <= 4 &&
    nav.deviceMemory !== undefined &&
    nav.deviceMemory <= 2
  );
}

/** Canvas resolution: the device's pixel ratio capped at 2, at 1.5 in low power (#79 decision 3, DPR ≤ 2). */
export function boardResolution(devicePixelRatio: number, lowPower: boolean): number {
  return Math.min(Math.max(1, devicePixelRatio), lowPower ? 1.5 : 2);
}

/** Island plan I-R1: the most backing pixels the board canvas gets, and in low power (#79 decision 3). */
export const PIXEL_BUDGET = 2_200_000;
export const LOW_POWER_PIXEL_BUDGET = 1_500_000;

/**
 * Backing px per canvas px for a `width` × `height` canvas shown at `cssPerCanvasPx` CSS px per canvas px: sharp at
 * the device's pixel ratio (capped as in `boardResolution`), never past the pixel budget, and lower where the page
 * shows the canvas smaller than its own size only down to 1. Below 1 the canvas's own width and height would be under
 * its size in canvas px, and where the page sizes the canvas from them (`width: auto`, phone landscape and tablet
 * side grid) it would shrink with every measure and never grow back. The full-screen slot of redesign M1 stretches
 * the canvas to the slot whatever its own size, so it passes a lower `floor` (BoardCanvas `fill`).
 */
export function fittedResolution(
  cssPerCanvasPx: number,
  devicePixelRatio: number,
  lowPower: boolean,
  width: number,
  height: number,
  floor = 1,
): number {
  const dpr = Math.min(Math.max(1, devicePixelRatio), lowPower ? 1.5 : 2);
  const budget = Math.sqrt((lowPower ? LOW_POWER_PIXEL_BUDGET : PIXEL_BUDGET) / (width * height));
  const wanted = dpr * (cssPerCanvasPx > 0 ? cssPerCanvasPx : 1);
  // Two decimals: a sub-pixel change of the slot does not cache the island again.
  return Math.round(Math.max(floor, Math.min(wanted, budget)) * 100) / 100;
}

/** Whether this browser reports a weak device (`isLowPowerDevice`) or the board stepped down on its own (autoPower.ts). */
export function lowPowerHere(): boolean {
  return powerStep() >= 1 || isLowPowerDevice(navigator as Navigator & { deviceMemory?: number });
}

/**
 * Island audit H1: canvas MSAA only below 2 backing px per canvas px. From 2 up it shows only on the edges of tokens
 * and flags, and costs about 11 MB of GPU memory and a third of the pixel work on a phone.
 */
export function canvasAntialias(resolution: number): boolean {
  return resolution < 2;
}

/**
 * The island cache's longest side, in texture px (island audit H1). Under 2048 (re-audit r2 i4 M1): Pixi rounds the
 * cache's bounds up and the texture pool takes the next power of two, so exactly 2048 became a 4096 texture.
 */
export const GROUND_CACHE_MAX_SIDE = 2040;

/**
 * Resolution of the island's cached texture: `sharpness` times the canvas's, because the camera zooms into it, capped
 * at 4 and so that its longest side stays within GROUND_CACHE_MAX_SIDE.
 */
export function groundCacheResolution(
  canvasResolution: number,
  sharpness: number,
  width: number,
  height: number,
): number {
  return Math.min(
    4,
    canvasResolution * sharpness,
    GROUND_CACHE_MAX_SIDE / Math.max(width, height, 1),
  );
}

export async function createBoardApp(opts: BoardAppOptions): Promise<Application> {
  removeUnusedPixiSystems();
  // Before init: the renderer's scheduler adds itself to Ticker.system there, which would start its loop.
  Ticker.system.autoStart = false;
  const app = new Application();
  const deviceResolution = boardResolution(
    window.devicePixelRatio * Math.max(1, opts.displayScale ?? 1),
    lowPowerHere(),
  );
  await app.init({
    width: opts.width,
    height: opts.height,
    background: opts.background,
    antialias: canvasAntialias(deviceResolution),
    resolution: opts.resolution ?? deviceResolution,
    // The canvas keeps its CSS size; only its backing store follows the resolution.
    autoDensity: true,
    preference: 'webgl',
    // The board is still most of the time: BoardView renders on change and runs the ticker only while tokens hop,
    // so an idle match does not redraw 60 times a second (battery, and CPU in headless e2e).
    autoStart: false,
  });
  if ('accessibility' in app.renderer) {
    app.destroy(true);
    throw new Error('PixiJS AccessibilitySystem is still active (ADR 0007 F2)');
  }
  stepSystemTickerOnBoardFrames(app);
  return app;
}
