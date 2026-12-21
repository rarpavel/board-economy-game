/**
 * #79 decision 3 and island re-audit r2 H19: the board steps itself down when the device cannot keep up. It watches
 * the gaps between animation frames while the island lives; when a window of AUTO_POWER_WINDOW_MS shows a p95 gap
 * over AUTO_POWER_P95_MS, it takes one step: first economy (15 life frames, 30 fps cap, fewer particles, resolution
 * 1.5), then no life at all. A window that keeps up ends the watch. The step holds for the page's session, so the next
 * match starts where this one ended. The player's own settings are never changed: this only adds to them.
 */

/** Gaps between animation frames over this, in ms at the 95th percentile, mean the device does not keep up. */
export const AUTO_POWER_P95_MS = 20;
/** Frames of this much time (sum of the gaps) make one window. */
export const AUTO_POWER_WINDOW_MS = 5000;
/** The first frames after a start lay the board out and load the skin: not counted. */
export const AUTO_POWER_WARMUP_MS = 1000;
/** A gap this long is a pause (another tab, a sleeping phone, a debugger), not a slow frame. */
const PAUSE_MS = 1000;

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
}

/**
 * Collects the gaps between animation frames and steps the session down when a window is slow. `frame(gap)` on every
 * animation frame while the island lives (never across a pause: the clock starts counting again after one). Done after
 * a window that keeps up or at the last step.
 */
export class FrameWatch {
  private gaps: number[] = [];
  private sum = 0;
  private warm = 0;
  private done = sessionStep === 2;

  get watching(): boolean {
    return !this.done;
  }

  frame(gap: number): void {
    if (this.done || !(gap > 0) || gap >= PAUSE_MS) return;
    if (this.warm < AUTO_POWER_WARMUP_MS) {
      this.warm += gap;
      return;
    }
    this.gaps.push(gap);
    this.sum += gap;
    if (this.sum < AUTO_POWER_WINDOW_MS) return;
    const slow = p95(this.gaps) > AUTO_POWER_P95_MS;
    this.gaps = [];
    this.sum = 0;
    if (!slow) {
      this.done = true;
      return;
    }
    stepDown();
    // The new step settles (a new resolution caches the island again) before the next window counts.
    this.warm = 0;
    this.done = sessionStep === 2;
  }
}
