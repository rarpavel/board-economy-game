/**
 * Gesture layer of the island (island plan I-G1, audit C1/H4): turns Pointer Events into what the board does with
 * them. One pointer that moves past the slop pans; two pointers pinch (zoom about their midpoint) and pan with it; a
 * pointer that comes up where it went down is a tap, and a second tap close in time and place is a double tap. Pure:
 * points and times come in, intents go out, so tests drive it without a DOM and the board decides what each one does.
 */

export interface GesturePoint {
  readonly x: number;
  readonly y: number;
}

export type GestureIntent =
  | { readonly kind: 'tap'; readonly x: number; readonly y: number }
  | { readonly kind: 'doubleTap'; readonly x: number; readonly y: number }
  /** Move the board by `dx`, `dy` (the content follows the finger). */
  | { readonly kind: 'pan'; readonly dx: number; readonly dy: number }
  /** Scale the board by `factor` about the point `x`, `y`, which stays under the fingers. */
  | { readonly kind: 'zoom'; readonly factor: number; readonly x: number; readonly y: number };

export interface GestureOptions {
  /** Movement below this, in px, is still a tap (a finger is never quite still). */
  readonly slop: number;
  /** A second tap within this many ms of the first is a double tap. */
  readonly doubleTapMs: number;
  /** ...and within this many px of it. */
  readonly doubleTapPx: number;
}

/** Slop and double tap as browsers and native maps use them, in CSS px and ms. */
export const DEFAULT_GESTURES: GestureOptions = { slop: 8, doubleTapMs: 300, doubleTapPx: 24 };

/** The tap that has just picked a cell: which, when (ms) and where (CSS px). */
export interface PickTap {
  readonly cell: number;
  readonly t: number;
  readonly at: GesturePoint;
}

/** A second tap on the cell a tap has just picked, this soon, is a slow double tap, not a close (re-audit r6 i2 L3). */
const SLOW_DOUBLE_TAP_MS = 600;

/**
 * Whether a finger's tap is the slow second half of a double tap on the cell `picked` chose. Once the
 * board has `moved` to that cell under the finger, the same spot counts too, whatever tile (or water) lies there now.
 */
export function isSlowDoubleTap(
  picked: PickTap,
  tap: { readonly cell: number | null; readonly t: number; readonly at: GesturePoint },
  moved: boolean,
): boolean {
  if (tap.t - picked.t >= SLOW_DOUBLE_TAP_MS) return false;
  if (tap.cell === picked.cell) return true;
  return moved && dist(picked.at, tap.at) <= DEFAULT_GESTURES.doubleTapPx;
}

interface Pointer {
  readonly start: GesturePoint;
  at: GesturePoint;
}

export class GestureTracker {
  private readonly opts: GestureOptions;
  private readonly pointers = new Map<number, Pointer>();
  /** Since the first pointer went down: did it become a pan or a pinch (then no tap on release)? */
  private dragged = false;
  private lastTap: { readonly at: GesturePoint; readonly t: number } | null = null;

  constructor(opts: GestureOptions = DEFAULT_GESTURES) {
    this.opts = opts;
  }

  /** Pointers down now. */
  get count(): number {
    return this.pointers.size;
  }

  /** Whether this pointer went down on the board (a release elsewhere is not the board's gesture). */
  has(id: number): boolean {
    return this.pointers.has(id);
  }

  /** Whether the current contact has turned into a pan or a pinch. */
  get dragging(): boolean {
    return this.dragged;
  }

  down(id: number, p: GesturePoint): void {
    if (this.pointers.size === 0) this.dragged = false;
    // A second finger makes it a pinch: never a tap any more.
    if (this.pointers.size > 0) this.dragged = true;
    this.pointers.set(id, { start: p, at: p });
  }

  move(id: number, p: GesturePoint): GestureIntent[] {
    const ptr = this.pointers.get(id);
    if (ptr === undefined) return [];
    if (this.pointers.size === 1) {
      if (!this.dragged && dist(ptr.start, p) < this.opts.slop) {
        ptr.at = p;
        return [];
      }
      // Past the slop the pan starts from where the finger is, so the board does not jump by the slop.
      const from = ptr.at;
      this.dragged = true;
      ptr.at = p;
      const dx = p.x - from.x;
      const dy = p.y - from.y;
      return dx === 0 && dy === 0 ? [] : [{ kind: 'pan', dx, dy }];
    }
    const [a, b] = this.firstTwo();
    if (a === undefined || b === undefined || (ptr !== a && ptr !== b)) {
      ptr.at = p;
      return [];
    }
    const before = { mid: mid(a.at, b.at), span: dist(a.at, b.at) };
    ptr.at = p;
    const after = { mid: mid(a.at, b.at), span: dist(a.at, b.at) };
    const out: GestureIntent[] = [];
    const dx = after.mid.x - before.mid.x;
    const dy = after.mid.y - before.mid.y;
    if (dx !== 0 || dy !== 0) out.push({ kind: 'pan', dx, dy });
    if (before.span > 0 && after.span > 0 && after.span !== before.span) {
      out.push({ kind: 'zoom', factor: after.span / before.span, x: after.mid.x, y: after.mid.y });
    }
    return out;
  }

  up(id: number, p: GesturePoint, t: number): GestureIntent[] {
    const ptr = this.pointers.get(id);
    if (ptr === undefined) return [];
    this.pointers.delete(id);
    if (this.pointers.size > 0 || this.dragged || dist(ptr.start, p) >= this.opts.slop) {
      return [];
    }
    const last = this.lastTap;
    if (
      last !== null &&
      t - last.t <= this.opts.doubleTapMs &&
      dist(last.at, p) <= this.opts.doubleTapPx
    ) {
      this.lastTap = null;
      return [{ kind: 'doubleTap', x: p.x, y: p.y }];
    }
    this.lastTap = { at: p, t };
    return [{ kind: 'tap', x: p.x, y: p.y }];
  }

  /** Forget every pointer (a first finger down while some were never released: the page lost their pointerup). */
  reset(): void {
    this.pointers.clear();
    this.dragged = false;
  }

  /** The browser took the pointer (scroll, system gesture): it ends without a tap. */
  cancel(id: number): void {
    if (this.pointers.delete(id) && this.pointers.size > 0) this.dragged = true;
  }

  private firstTwo(): [Pointer | undefined, Pointer | undefined] {
    const it = this.pointers.values();
    return [it.next().value, it.next().value];
  }
}

function dist(a: GesturePoint, b: GesturePoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function mid(a: GesturePoint, b: GesturePoint): GesturePoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
