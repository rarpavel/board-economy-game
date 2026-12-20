/**
 * PixiJS setup shared by every board view. Applies ADR 0007 F2: PixiJS's own AccessibilitySystem is removed, because
 * the DOM «План» layer is the only accessible view of the board.
 */
// Loads every browser extension now instead of lazily inside app.init(), so the one below can be removed.
import 'pixi.js/browser';
import {
  AccessibilitySystem,
  Application,
  CanvasRenderer,
  WebGLRenderer,
  WebGPURenderer,
  extensions,
} from 'pixi.js';

let a11yRemoved = false;

function removePixiAccessibility(): void {
  if (a11yRemoved) return;
  // extensions.remove() only drops what a loaded renderer has registered, so the renderers must be loaded first.
  for (const renderer of [WebGLRenderer, WebGPURenderer, CanvasRenderer]) {
    if (typeof renderer !== 'function') throw new Error('PixiJS renderer module not loaded');
  }
  extensions.remove(AccessibilitySystem);
  a11yRemoved = true;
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
 * side grid) it would shrink with every measure and never grow back; the full-zone slot of redesign M1 lifts that.
 */
export function fittedResolution(
  cssPerCanvasPx: number,
  devicePixelRatio: number,
  lowPower: boolean,
  width: number,
  height: number,
): number {
  const dpr = Math.min(Math.max(1, devicePixelRatio), lowPower ? 1.5 : 2);
  const budget = Math.sqrt((lowPower ? LOW_POWER_PIXEL_BUDGET : PIXEL_BUDGET) / (width * height));
  const wanted = dpr * (cssPerCanvasPx > 0 ? cssPerCanvasPx : 1);
  // Two decimals: a sub-pixel change of the slot does not cache the island again.
  return Math.round(Math.max(1, Math.min(wanted, budget)) * 100) / 100;
}

/** Whether this browser reports a weak device (`isLowPowerDevice`). */
export function lowPowerHere(): boolean {
  return isLowPowerDevice(navigator as Navigator & { deviceMemory?: number });
}

export async function createBoardApp(opts: BoardAppOptions): Promise<Application> {
  removePixiAccessibility();
  const app = new Application();
  await app.init({
    width: opts.width,
    height: opts.height,
    background: opts.background,
    antialias: true,
    resolution: boardResolution(
      window.devicePixelRatio * Math.max(1, opts.displayScale ?? 1),
      isLowPowerDevice(navigator as Navigator & { deviceMemory?: number }),
    ),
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
  return app;
}
