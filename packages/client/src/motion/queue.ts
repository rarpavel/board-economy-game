/**
 * Presentation queue of the client motion (#88, ADR 0004). The event queue of #50 stays the scheduler (budget, ×2
 * catch-up, drop to the final state); this class drives it from the motion clock, wakes the frame source when events
 * come and stops it when nothing plays, and fast-forwards on skip. Buttons and public marks still come from the server
 * state, never from the end of a tween (D4 H4).
 */
import type { WireEvent } from '@rollisle/protocol';
import { EventQueue, type GameEvent, type QueueListener } from '../events/eventQueue.ts';
import { durationMs } from './durations.ts';
import type { MotionMode } from './timing.ts';
import {
  advanceMotion,
  finishMotion,
  killMotion,
  motionBusy,
  motionNow,
  sleepMotion,
} from './clock.ts';

/** Frame source of the board: the PixiJS ticker in the app, a fake in tests. */
export interface MotionDriver {
  /** Start calling `tick` every frame. */
  start(): void;
  /** Stop calling `tick`; the last frame is drawn. */
  stop(): void;
}

export interface MotionQueueOptions {
  /** Animation mode (#89); timers never depend on it. */
  readonly mode?: MotionMode;
  /** Time factor per event, e.g. 0.7 for others' turns. */
  readonly factor?: (e: GameEvent) => number;
  /** Per-frame systems outside the timelines (the camera); returns true while they still move. */
  readonly frame?: (dtMs: number) => boolean;
}

export class MotionQueue {
  private readonly queue: EventQueue;
  private readonly driver: MotionDriver;
  private readonly frame: (dtMs: number) => boolean;
  private running = false;
  private mode: MotionMode;
  /** The event played last, for the slot of the next one. */
  private last: GameEvent | null = null;

  constructor(listener: QueueListener, driver: MotionDriver, options: MotionQueueOptions = {}) {
    this.mode = options.mode ?? 'normal';
    // The slot of a move depends on the event played before it (a card move leaps, island plan I-M7).
    const played: QueueListener = {
      ...listener,
      onPlay: (p) => {
        this.last = p.event;
        listener.onPlay(p);
      },
      onJump: (dropped) => {
        this.last = null;
        listener.onJump(dropped);
      },
    };
    this.queue = new EventQueue(played, 'normal', options.factor, (e) =>
      durationMs(e, this.mode, this.last),
    );
    this.driver = driver;
    this.frame = options.frame ?? (() => false);
  }

  get currentMode(): MotionMode {
    return this.mode;
  }

  /** Takes effect from the next event; what plays now finishes as it started. */
  setMode(mode: MotionMode): void {
    this.mode = mode;
  }

  /** One `events` message of the room. */
  push(seq: number, events: readonly WireEvent[]): void {
    this.queue.push(seq, events);
    this.wake();
  }

  /** A full state replaced everything: queued events are stale and running motion jumps to its end. */
  reset(): void {
    this.queue.reset();
    this.last = null;
    finishMotion();
  }

  /** The board is going away: drop everything without touching its (maybe destroyed) objects. */
  dispose(): void {
    this.queue.reset();
    killMotion();
    this.running = false;
  }

  /**
   * Every event has played and `onIdle` has run; what they started may still tween (the camera easing to the overview).
   * Re-audit r6 i3 M1: a state that comes in that tail must not wait for an `onIdle` that will not come again.
   */
  get eventsSettled(): boolean {
    return this.queue.isIdle;
  }

  /** Nothing queued, nothing tweening. */
  get isIdle(): boolean {
    return this.queue.isIdle && !motionBusy();
  }

  /**
   * Tap on the board or Esc (#88 decision 5): what plays and what waits jumps to the final state now. Events that
   * come later play normally.
   */
  skip(): void {
    finishMotion();
    this.queue.flush(motionNow());
    this.wake();
  }

  /** One frame. */
  tick(dtMs: number): void {
    advanceMotion(dtMs);
    this.queue.update(motionNow());
    const moving = this.frame(dtMs);
    if (!moving && this.isIdle) this.rest();
  }

  /** Something started moving outside the queue (the camera, a count-up): run frames until it rests. */
  wake(): void {
    if (this.running) return;
    this.running = true;
    this.driver.start();
  }

  private rest(): void {
    if (!this.running) return;
    this.running = false;
    sleepMotion();
    this.driver.stop();
  }
}
