/**
 * Camera of the board as a system with a target and a spring (#88 decision 7, D4 «Для рушія»), not per-tween code:
 * the board sets where to look and how close, the camera eases there on every frame with a critically damped spring
 * (no overshoot), and following a moving token is a target that changes each frame. Pure and time-based, so tests
 * step it with fake frames and a 30 fps economy mode lags no more than 60 fps.
 */
import { CAMERA_LAG_MS, TIMING, ZOOM, type MotionMode } from './timing.ts';

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Look {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/** Position and scale of the world container for the current look, kept inside the board. */
export interface WorldTransform {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

interface Axis {
  value: number;
  speed: number;
}

/**
 * Island plan I-R3: board px along each edge of the canvas that the page's own chrome (HUD, dock, side panels) covers
 * for good. The overview fits the whole board into what is left, and every look is centred there.
 */
export interface SafeArea {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export const NO_SAFE_AREA: SafeArea = { top: 0, right: 0, bottom: 0, left: 0 };

/** Spring step small enough for stability whatever the frame time. */
const SUB_STEP_MS = 8;
/** Settled: within half a pixel and 0.5% zoom, too little to see. */
const SETTLED_PX = 0.5;
const SETTLED_ZOOM = 0.005;
/** A card never takes the whole board: some strip stays for the look. */
const MAX_INSET = 0.85;
/** Re-audit r3 i2 M1: share of the drawn board (or of the visible band) a drag may take past the band's edge. */
const QUARTER = 0.25;

function spring(a: Axis, target: number, omega: number, dtMs: number): void {
  for (let left = dtMs; left > 0; left -= SUB_STEP_MS) {
    const dt = Math.min(SUB_STEP_MS, left) / 1000;
    // Critically damped: x'' = −2ωx' − ω²(x − target), semi-implicit Euler.
    a.speed += (-2 * omega * a.speed - omega * omega * (a.value - target)) * dt;
    a.value += a.speed * dt;
  }
}

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

export class Camera {
  private view: Size;
  private readonly ax: Axis;
  private readonly ay: Axis;
  private readonly az: Axis = { value: 1, speed: 0 };
  /** Board height covered from below by a decision card (Z1), in view px; eased like the zoom. */
  private readonly ai: Axis = { value: 0, speed: 0 };
  private insetTarget = 0;
  /** The look's y after `setInset` kept a point, and by how much it moved it (З415). */
  private keepShift: { y: number; dy: number } | null = null;
  /** The safe area's four sides, eased like the inset. */
  private readonly safe = {
    top: { value: 0, speed: 0 },
    right: { value: 0, speed: 0 },
    bottom: { value: 0, speed: 0 },
    left: { value: 0, speed: 0 },
  } satisfies Record<keyof SafeArea, Axis>;
  private safeTarget: SafeArea = NO_SAFE_AREA;
  /** The drawn board's size, centred in the view; the whole view when null. */
  private content: Size | null = null;
  private target: Look;
  private follow: (() => { x: number; y: number }) | null = null;
  private mode: MotionMode = 'normal';
  /** Zoom changes towards and away from the overview: an own turn has exactly one of each. */
  zoomIns = 0;
  zoomOuts = 0;

  constructor(view: Size) {
    this.view = view;
    this.target = { x: view.width / 2, y: view.height / 2, zoom: 1 };
    this.ax = { value: this.target.x, speed: 0 };
    this.ay = { value: this.target.y, speed: 0 };
  }

  /**
   * The board was laid out again at a new size (island plan I-R1): the look keeps its place relative to the board, at
   * the same zoom, and the card inset keeps its share of the height.
   */
  resize(view: Size): void {
    const kx = view.width / this.view.width;
    const ky = view.height / this.view.height;
    this.view = view;
    this.target = { ...this.target, x: this.target.x * kx, y: this.target.y * ky };
    this.ax.value *= kx;
    this.ay.value *= ky;
    this.ai.value *= ky;
    this.setInset(this.insetTarget * ky);
  }

  setMode(mode: MotionMode): void {
    this.mode = mode;
  }

  /** Look at a point at `zoom` (1 = the whole board). */
  lookAt(x: number, y: number, zoom: number): void {
    this.follow = null;
    this.setTarget({ x, y, zoom });
  }

  /** Keep a moving point (the hopping token) in the frame at `zoom`. */
  track(point: () => { x: number; y: number }, zoom: number): void {
    this.follow = point;
    const p = point();
    this.setTarget({ x: p.x, y: p.y, zoom });
  }

  /** Back to the whole board. */
  overview(): void {
    this.lookAt(this.view.width / 2, this.view.height / 2, 1);
  }

  /**
   * A decision card covers the bottom `px` of the board (Z1, #92): the look is centred in the part still visible
   * above it, and the board may slide up under the card so a cell near its bottom edge stays in view. `keep` (the
   * picked cell) is not slid up past the top of the visible part, or `keep.top` if lower (З415).
   */
  setInset(px: number, keep?: { x: number; y: number; top?: number }): void {
    // Where the kept cell is heading now, a kept shift included: a card that changes its height in two steps (a slow
    // phone) would else start the second from the place under the HUD that the first one kept it out of (issue 341).
    const before = keep === undefined ? 0 : this.settledY(keep.y);
    // The last kept shift is undone first, if the look is still where it put it, so closing the card gives back the
    // player's own view.
    const shift = this.keepShift;
    this.keepShift = null;
    if (shift !== null && this.target.y === shift.y)
      this.target = { ...this.target, y: shift.y + shift.dy };
    this.insetTarget = Math.min(Math.max(0, px), this.view.height * MAX_INSET);
    if (keep === undefined || this.follow !== null) return;
    // Postponed Low E03 (island re-audit r6 i2 L2, spec §25 З415): the strip over the card is shorter, so the look
    // centred in it slid the board up, and a picked cell near the top went under the HUD (3 of 92 taps on a zoomed
    // board). A kept point the card moves up stops at the visible part's top, or where it was if that is higher.
    const after = this.settledY(keep.y);
    const top = Math.max(this.frame(this.target.zoom, true).y0, keep.top ?? 0);
    const want = Math.max(after, Math.min(before, top));
    if (want <= after + 0.5) return;
    const { scale } = this.frame(this.target.zoom, true);
    const dy = (want - after) / scale;
    const y = this.target.y - dy;
    this.target = { ...this.target, y };
    this.keepShift = { y, dy };
  }

  /** Where world `y` settles in the view, for the look, zoom, safe area and inset the camera heads to. */
  private settledY(y: number): number {
    const { height: h } = this.view;
    const f = this.frame(this.target.zoom, true);
    const size = h * f.scale;
    const ty =
      size <= f.y1 - f.y0
        ? f.y0 + (f.y1 - f.y0 - size) / 2
        : Math.max(Math.min((f.y0 + f.y1) / 2 - this.target.y * f.scale, f.y0), f.y1 - size);
    return ty + y * f.scale;
  }

  /**
   * The page's chrome covers `area` of the canvas for good (island plan I-R3, redesign M1): the overview shrinks the
   * board into the rest, looks are centred in it, and a zoomed board may slide under the chrome. Each pair of opposite
   * sides keeps at least 15 % of the canvas.
   */
  setSafeArea(area: SafeArea): void {
    const { width: w, height: h } = this.view;
    const pair = (a: number, b: number, size: number): [number, number] => {
      const [x, y] = [Math.max(0, a), Math.max(0, b)];
      const k = x + y > size * MAX_INSET ? (size * MAX_INSET) / (x + y) : 1;
      return [x * k, y * k];
    };
    const [left, right] = pair(area.left, area.right, w);
    const [top, bottom] = pair(area.top, area.bottom, h);
    this.safeTarget = { top, right, bottom, left };
  }

  /**
   * The board's drawn part is `size`, centred in the view (redesign M1: a phone's full-screen canvas has water above
   * and below the island). The overview fits this part, not the whole view, into the safe area; null is the view.
   */
  setContent(size: Size | null): void {
    this.content = size;
  }

  /** The safe area the camera is heading to, in view px. */
  get safeArea(): SafeArea {
    return this.safeTarget;
  }

  /** Board height a decision card covers from below, in view px (the target, not the eased value). */
  get inset(): number {
    return this.insetTarget;
  }

  /** Jump to the target at once (reduced motion, a full state). */
  snap(): void {
    if (this.follow !== null) this.retarget();
    for (const [a, v] of [
      [this.ax, this.target.x],
      [this.ay, this.target.y],
      [this.az, this.target.zoom],
      [this.ai, this.insetTarget],
      [this.safe.top, this.safeTarget.top],
      [this.safe.right, this.safeTarget.right],
      [this.safe.bottom, this.safeTarget.bottom],
      [this.safe.left, this.safeTarget.left],
    ] as const) {
      a.value = v;
      a.speed = 0;
    }
  }

  /** One frame; true while the camera still moves. */
  step(dtMs: number): boolean {
    if (this.follow !== null) this.retarget();
    const cam = TIMING[this.mode].cam;
    if (cam === 0) {
      this.snap();
      return false;
    }
    // A critically damped spring trails a steadily moving target by 2/ω, and settles to ~2% in about 5.8/ω.
    const omega = 2000 / CAMERA_LAG_MS;
    const zoomOmega = 5800 / cam;
    spring(this.ax, this.target.x, omega, dtMs);
    spring(this.ay, this.target.y, omega, dtMs);
    spring(this.az, this.target.zoom, zoomOmega, dtMs);
    spring(this.ai, this.insetTarget, zoomOmega, dtMs);
    for (const side of SIDES) spring(this.safe[side], this.safeTarget[side], zoomOmega, dtMs);
    return this.moving();
  }

  /** Still easing towards the target, or following something. */
  moving(): boolean {
    const near = (a: Axis, v: number, eps: number): boolean =>
      Math.abs(a.value - v) < eps && Math.abs(a.speed) < eps * 10;
    return !(
      near(this.ax, this.target.x, SETTLED_PX) &&
      near(this.ay, this.target.y, SETTLED_PX) &&
      near(this.az, this.target.zoom, SETTLED_ZOOM) &&
      near(this.ai, this.insetTarget, SETTLED_PX) &&
      SIDES.every((side) => near(this.safe[side], this.safeTarget[side], SETTLED_PX))
    );
  }

  /** Where the camera is heading (the look it settles at). */
  get aim(): Look {
    return { ...this.target };
  }

  get look(): Look {
    return { x: this.ax.value, y: this.ay.value, zoom: this.az.value };
  }

  /**
   * World container transform: centre the look in the visible part, never show past the board's top and side edges.
   * Without a card the bottom edge holds too; with one, a zoomed look may slide the board's bottom under the card
   * (Z1). The overview (zoom 1) keeps the whole board in place, top included: the slide grows with the zoom.
   *
   * With a safe area (I-R3) the visible part is the canvas less the chrome: the overview shrinks the board to fit in
   * it, centred. Zoom is counted from that overview, so on an axis where the zoomed board still fits it stays centred
   * there (the look is ignored on that axis); where it is larger it covers the visible part, sliding under the chrome
   * rather than showing past its own edges.
   * Without one this is the transform above.
   */
  transform(): WorldTransform {
    const { width: w, height: h } = this.view;
    const f = this.frame();
    /** Board of `size` on an axis whose visible part is [a, b]: centred if it fits, else covering it. */
    const place = (a: number, b: number, size: number, look: number): number =>
      size <= b - a
        ? a + (b - a - size) / 2
        : Math.max(Math.min((a + b) / 2 - look * f.scale, a), b - size);
    return {
      x: place(f.x0, f.x1, w * f.scale, this.ax.value),
      y: place(f.y0, f.y1, h * f.scale, this.ay.value),
      scale: f.scale,
    };
  }

  /**
   * The player drags the board by `dx`, `dy` view px (island plan I-G1): the look moves at once, no spring, and stays
   * where it still moves the board. Following a token stops; the next camera cue takes over again (D28).
   */
  panBy(dx: number, dy: number): void {
    const { scale } = this.frame();
    this.follow = null;
    const [cx, cy] = [this.ax.value, this.ay.value];
    const [nx, ny] = [cx - dx / scale, cy - dy / scale];
    const [kx, ky] = this.clampLook(cx, cy);
    const [mx, my] = this.clampLook(nx, ny);
    // A look that a cue or a pick left outside the band (they are not kept to it) comes back as the finger moves
    // toward it and holds against a move away; it does not jump into the band at the first drag (review of r3 C1).
    const toward = (cur: number, next: number, kept: number, moved: number): number => {
      if (Math.abs(cur - kept) < 1e-6) return moved;
      if (Math.sign(next - cur) !== Math.sign(kept - cur)) return cur;
      return Math.abs(next - cur) < Math.abs(kept - cur) ? next : moved;
    };
    const x = toward(cx, nx, kx, mx);
    const y = toward(cy, ny, ky, my);
    this.target = { ...this.target, x, y };
    this.ax.value = x;
    this.ay.value = y;
    this.ax.speed = 0;
    this.ay.speed = 0;
  }

  /**
   * Zoom by `factor` about view point (`x`, `y`), which keeps the same spot of the board under it (a pinch, the wheel
   * at the cursor, a double tap), within [1, `max`]. `immediate` (a pinch) moves the camera at once; otherwise it eases
   * there from where it is heading, so two quick wheel notches make two full steps.
   */
  zoomAt(factor: number, x: number, y: number, max: number, immediate: boolean): void {
    const t = this.transform();
    const from = immediate ? this.az.value : this.target.zoom;
    const zoom = Math.min(max, Math.max(1, from * factor));
    // The board point under (x, y) now, and the look that keeps it there at the new zoom.
    const wx = (x - t.x) / t.scale;
    const wy = (y - t.y) / t.scale;
    // An eased move settles in the frame the safe area and the card inset head to: a card that has just come (the
    // double tap's first tap picked its cell) would otherwise slide the point from under the finger as it eases in.
    const settled = !immediate;
    const f = this.frame(zoom, settled);
    let [lx, ly] = [wx + ((f.x0 + f.x1) / 2 - x) / f.scale, wy + ((f.y0 + f.y1) / 2 - y) / f.scale];
    if (zoom <= 1) [lx, ly] = [this.view.width / 2, this.view.height / 2];
    this.follow = null;
    this.setTarget({ x: lx, y: ly, zoom });
    if (immediate) {
      this.az.value = zoom;
      this.az.speed = 0;
    }
    [lx, ly] = this.clampLook(lx, ly, zoom, settled);
    this.target = { ...this.target, x: lx, y: ly };
    if (immediate) {
      this.ax.value = lx;
      this.ay.value = ly;
      this.ax.speed = 0;
      this.ay.speed = 0;
    }
  }

  /**
   * Scale and visible part of the view at `zoom` (the current one by default), from the eased safe area and inset, or
   * from the ones they head to (`settled`).
   */
  private frame(
    zoom = this.az.value,
    settled = false,
  ): {
    scale: number;
    x0: number;
    x1: number;
    y0: number;
    y1: number;
  } {
    const { width: w, height: h } = this.view;
    const z = Math.max(1, zoom);
    const slide = Math.min(Math.max((z - 1) / (ZOOM - 1), 0), 1);
    const [top, right, bottom, left] = SIDES.map((side) =>
      Math.max(0, settled ? this.safeTarget[side] : this.safe[side].value),
    ) as [number, number, number, number];
    const cw = Math.min(w, this.content?.width ?? w);
    const ch = Math.min(h, this.content?.height ?? h);
    const fit = Math.min(1, (w - left - right) / cw, (h - top - bottom) / ch);
    return {
      scale: fit * z,
      x0: left,
      x1: w - right,
      y0: top,
      y1: Math.min(h - bottom, h - Math.max(0, settled ? this.insetTarget : this.ai.value) * slide),
    };
  }

  /** A look kept where it still moves the board at `zoom`: past that the board edge holds and a drag would stick. */
  private clampLook(x: number, y: number, zoom = this.az.value, settled = false): [number, number] {
    const { width: w, height: h } = this.view;
    const f = this.frame(zoom, settled);
    // Where the board fits on an axis it stays centred there: the look keeps to the centre, never drifts off it.
    const clamp = (a: number, b: number, size: number, look: number, centre: number): number => {
      if (size <= b - a) return centre;
      const mid = (a + b) / 2;
      return Math.min(Math.max(look, (mid - a) / f.scale), (mid - b + size) / f.scale);
    };
    const look: [number, number] = [
      clamp(f.x0, f.x1, w * f.scale, x, w / 2),
      clamp(f.y0, f.y1, h * f.scale, y, h / 2),
    ];
    if (this.content === null) return look;
    // Re-audit r3 i2 M1: a phone's canvas is the whole screen, mostly water around the island, so the view alone let a
    // drag take the island under the dock (y 474–793 over a dock from 656) where no button brought it back. The drawn
    // part keeps within the visible band, a quarter of itself out at most; bigger than the band, it covers all but
    // a quarter of it.
    const keep = (a: number, b: number, size: number, centre: number, l: number): number => {
      const s = f.scale;
      const half = Math.min(size, centre * 2) / 2;
      const w0 = centre - half;
      const w1 = centre + half;
      const mid = (a + b) / 2;
      const span = 2 * half * s;
      const band = b - a;
      const q = QUARTER * Math.min(span, band);
      const [lo, hi] =
        span <= band
          ? [w1 - (b + q - mid) / s, w0 + (mid - a + q) / s]
          : [w0 + (mid - a - q) / s, w1 - (b - q - mid) / s];
      return lo <= hi ? Math.min(Math.max(l, lo), hi) : l;
    };
    return [
      keep(f.x0, f.x1, this.content.width, w / 2, look[0]),
      keep(f.y0, f.y1, this.content.height, h / 2, look[1]),
    ];
  }

  private retarget(): void {
    const p = this.follow?.();
    if (p !== undefined) this.target = { ...this.target, x: p.x, y: p.y };
  }

  private setTarget(next: Look): void {
    if (this.target.zoom === 1 && next.zoom > 1) this.zoomIns++;
    if (this.target.zoom > 1 && next.zoom === 1) this.zoomOuts++;
    this.target = next;
  }
}
