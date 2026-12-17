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
}

export async function createBoardApp(opts: BoardAppOptions): Promise<Application> {
  removePixiAccessibility();
  const app = new Application();
  await app.init({
    width: opts.width,
    height: opts.height,
    background: opts.background,
    antialias: true,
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
