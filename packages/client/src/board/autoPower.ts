/**
 * #79 decision 3 and island re-audit r2 H19: the board steps itself down when the device cannot keep up. It watches
 * the gaps between animation frames while the island lives; when a window of AUTO_POWER_WINDOW_MS shows a p95 gap
 * over AUTO_POWER_P95_MS, it takes one step: first economy (15 life frames, 30 fps cap, fewer particles, resolution
 * 1.5), then no life at all. A window that keeps up ends the watch, or with `again` (a match's board, З711) is followed
 * by a rest and another look. The step holds for the page's session, so the next match starts where this one ended. The
 * player's own settings are never changed: this only adds to them.
 */

/** Gaps between animation frames over this, in ms at the 95th percentile, mean the device does not keep up. */
export const AUTO_POWER_P95_MS = 20;
/** Frames of this much time (sum of the gaps) make one window. */
export const AUTO_POWER_WINDOW_MS = 5000;
/** The first frames after a start lay the board out and load the skin: not counted. */
export const AUTO_POWER_WARMUP_MS = 1000;
/** A gap this long is a pause (another tab, a sleeping phone, a debugger), not a slow frame. */
const PAUSE_MS = 1000;
/**
 * Re-audit r3 i4 M2: a browser that caps animation frames (iOS Low Power Mode: 30 fps) gives even gaps of 33 ms on a
 * device that keeps up. A slow window whose median gap is between CAP_MIN_MS and CAP_MAX_MS and whose p95 stays within
 * CAP_SPREAD of it is such a cap, not a slow device; even gaps longer than a 30 fps frame are a slow GPU locked to the
 * display's refresh steps, which still steps down.
 */
export const CAP_MIN_MS = 25;
export const CAP_MAX_MS = 36;
export const CAP_SPREAD = 1.25;

/** What one window of frames said (re-audit r3 i4 M2: written to analytics, so the share of stepped-down boards is known). */
export interface PowerWindow {
  /** The session's step after this window. */
  readonly step: PowerStep;
  readonly medianMs: number;
  readonly p95Ms: number;
  /** The window was slow only because the browser capped the frame rate: no step taken. */
  readonly capped: boolean;
}

/**
 * З711: a phone that kept up at the start may not later (it heats up, the board fills with buildings), so a match's
 * board looks again this long after a window that kept up. Then two slow windows in a row are needed for a step: over a
 * whole match one busy window is chance.
 */
export const AUTO_POWER_REST_MS = 60_000;
/** Two slow windows further apart than this (another tab or an open sheet between them) are not in a row. */
export const AUTO_POWER_ROW_MS = 30_000;

export interface FrameWatchOptions {
  /** Look again after `AUTO_POWER_REST_MS` instead of ending with the first window that keeps up; off by default. */
  readonly again?: boolean;
  /** Tell a browser's frame cap from a slow device (`CAP_MIN_MS`, `CAP_SPREAD`); off keeps the plain p95 rule. */
  readonly capAware?: boolean;
  /** Called for the first window and for every step after it, not for each later window that keeps up. */
  readonly onWindow?: (w: PowerWindow) => void;
}

/** The median of `samples` (lower middle); 0 for none. */
export function median(samples: readonly number[]): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
}

/**
 * Whether a slow window's gaps are a browser's frame cap: even, and from `minMs` to `CAP_MAX_MS` (`CAP_SPREAD`). The
 * default is the 30 fps cap, about 33 ms.
 */
export function cappedWindow(medianMs: number, p95Ms: number, minMs = CAP_MIN_MS): boolean {
  return medianMs >= minMs && medianMs <= CAP_MAX_MS && p95Ms <= medianMs * CAP_SPREAD;
}

/** 0: full; 1: economy; 2: economy and no life. */
export type PowerStep = 0 | 1 | 2;

/** The 95th percentile of `samples` (nearest rank); 0 for none. */
export function p95(samples: readonly number[]): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)] ?? 0;
}

let sessionStep: PowerStep = 0;
const listeners = new Set<(step: PowerStep) => void>();

/** The step the board reached in this page so far. */
export function powerStep(): PowerStep {
  return sessionStep;
}

/** Called with the new step whenever the board steps down; returns the unsubscribe. */
export function onPowerStep(listener: (step: PowerStep) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function stepDown(): void {
  if (sessionStep === 2) return;
  sessionStep = (sessionStep + 1) as PowerStep;
  for (const l of [...listeners]) l(sessionStep);
}

/** The `board_power` analytics props for a window (texts-v1 §10), within the schema's bounds. */
export function powerProps(w: PowerWindow): {
  step: number;
  median_ms: number;
  p95_ms: number;
  capped: boolean;
} {
  const ms = (v: number): number => Math.min(1000, Math.max(0, Math.round(v)));
  return { step: w.step, median_ms: ms(w.medianMs), p95_ms: ms(w.p95Ms), capped: w.capped };
}

const windowListeners = new Set<(w: PowerWindow) => void>();

/** Called with every window a match's board decided on (analytics listens, `powerAnalytics.ts`); returns the unsubscribe. */
export function onPowerWindow(listener: (w: PowerWindow) => void): () => void {
  windowListeners.add(listener);
  return () => windowListeners.delete(listener);
}

/** A board tells what its window said. */
export function reportPowerWindow(w: PowerWindow): void {
  for (const l of [...windowListeners]) l(w);
}

/**
 * Re-audit r3 i4 M3: how the buildings' mip levels are filtered. A blend of two levels ('linear') keeps a phone's
 * overview buildings sharp and is cheap on a GPU, but doubled the long frames in software GL: only a match's board
 * (`auto`, it watches its frames) at full power and without economy blends.
 */
export function buildingMipmapFilter(
  auto: boolean,
  step: PowerStep,
  economy: boolean,
): 'linear' | 'nearest' {
  return auto && step === 0 && !economy ? 'linear' : 'nearest';
}

/** Tests only: back to full power with no listeners. */
export function resetPowerStep(): void {
  sessionStep = 0;
  listeners.clear();
  windowListeners.clear();
}

/**
 * Collects the gaps between animation frames and steps the session down when a window is slow. `frame(gap)` on every
 * animation frame while the island lives (never across a pause: the clock starts counting again after one). Done at the
 * last step or after a window that keeps up; with `again` such a window is only followed by a rest.
 */
export class FrameWatch {
  private gaps: number[] = [];
  private sum = 0;
  private warm = 0;
  private done = sessionStep === 2;
  /** Frame time left to rest before the next window (`again`). */
  private rest = 0;
  /** The first window has kept up: from here on a step takes two slow windows in a row. */
  private kept = false;
  /** When the slow window that waits for a second one ended. */
  private slowAt: number | null = null;
  private readonly options: FrameWatchOptions;

  constructor(options: FrameWatchOptions = {}) {
    this.options = options;
  }

  get watching(): boolean {
    return !this.done;
  }

  /** `at` is the frame's own time: it tells windows in a row from windows with a pause between them. */
  frame(gap: number, at = 0): void {
    if (this.done || !(gap > 0) || gap >= PAUSE_MS) return;
    if (this.rest > 0) {
      this.rest -= gap;
      return;
    }
    if (this.warm < AUTO_POWER_WARMUP_MS) {
      this.warm += gap;
      return;
    }
    this.gaps.push(gap);
    this.sum += gap;
    if (this.sum < AUTO_POWER_WINDOW_MS) return;
    const p95Ms = p95(this.gaps);
    const medianMs = median(this.gaps);
    const slow = p95Ms > AUTO_POWER_P95_MS;
    // A device that has kept up and now gives even 40-50 fps has a display that lowered its refresh rate, not a slow GPU.
    const capMin = this.kept ? 0 : CAP_MIN_MS;
    const capped = slow && this.options.capAware === true && cappedWindow(medianMs, p95Ms, capMin);
    this.gaps = [];
    this.sum = 0;
    const report = (): void =>
      this.options.onWindow?.({
        step: sessionStep,
        medianMs: Math.round(medianMs),
        p95Ms: Math.round(p95Ms),
        capped,
      });
    if (!slow || capped) {
      if (!this.kept) report();
      this.kept = true;
      this.slowAt = null;
      this.rest = AUTO_POWER_REST_MS;
      this.done = this.options.again !== true;
      return;
    }
    if (this.kept && (this.slowAt === null || at - this.slowAt > AUTO_POWER_ROW_MS)) {
      this.slowAt = at;
      return;
    }
    this.slowAt = null;
    stepDown();
    report();
    // The new step settles (a new resolution caches the island again) before the next window counts.
    this.warm = 0;
    this.done = sessionStep === 2;
  }
}
