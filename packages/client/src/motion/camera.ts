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
  /** The safe area's four sides, eased like the inset. */
  private readonly safe = {
    top: { value: 0, speed: 0 },
    right: { value: 0, speed: 0 },
    bottom: { value: 0, speed: 0 },
    left: { value: 0, speed: 0 },
  } satisfies Record<keyof SafeArea, Axis>;
  private safeTarget: SafeArea = NO_SAFE_AREA;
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
   * above it, and the board may slide up under the card so a cell near its bottom edge stays in view.
   */
  setInset(px: number): void {
    this.insetTarget = Math.min(Math.max(0, px), this.view.height * MAX_INSET);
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
    const z = Math.max(1, this.az.value);
    const slide = Math.min(Math.max((z - 1) / (ZOOM - 1), 0), 1);
    const [top, right, bottom, left] = SIDES.map((side) => Math.max(0, this.safe[side].value)) as [
      number,
      number,
      number,
      number,
    ];
    const fit = Math.min(1, (w - left - right) / w, (h - top - bottom) / h);
    const scale = fit * z;
    const x0 = left;
    const x1 = w - right;
    const y0 = top;
    const y1 = Math.min(h - bottom, h - Math.max(0, this.ai.value) * slide);
    /** Board of `size` on an axis whose visible part is [a, b]: centred if it fits, else covering it. */
    const place = (a: number, b: number, size: number, look: number): number =>
      size <= b - a
        ? a + (b - a - size) / 2
        : Math.max(Math.min((a + b) / 2 - look * scale, a), b - size);
    return {
      x: place(x0, x1, w * scale, this.ax.value),
      y: place(y0, y1, h * scale, this.ay.value),
      scale,
    };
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
