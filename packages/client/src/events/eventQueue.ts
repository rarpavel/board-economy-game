/**
 * Event queue with an animation budget (#50, design audit Z23, design system «Motion»). The server never waits for
 * animations: the client plays projected domain events in order, each for its duration; when it falls more than one
 * turn behind it plays ×2, and further behind it drops the rest and shows the final state. Buttons and the board's
 * public state come from the server state, never from the queue.
 *
 * Pure: time comes in through `update(nowMs)`, so tests drive it with a fake clock.
 */
import { ProjectedEvent, type WireEvent } from '@rollisle/protocol';
import { TIMING, hopTotal } from '../motion/timing.ts';

export type GameEvent = ReturnType<typeof ProjectedEvent.parse>;

/** Animation modes of the settings (motion v3): «Звичайні», «Швидкі» (×0.4), «Без анімацій». */
export type MotionMode = 'normal' | 'fast' | 'off';

const FAST = 0.4;

/** Base durations in the normal mode: the motion timing table (motion/timing.ts, prototype v3.1 `T.normal`). */
export function baseDurationMs(e: GameEvent): number {
  const t = TIMING.normal;
  switch (e.type) {
    case 'DICE_ROLLED':
      return t.dice;
    case 'MOVED':
      return hopTotal(e.payload.steps, 'normal');
    case 'PROPERTY_BOUGHT':
      return t.buy;
    case 'UPGRADE_BUILT':
    case 'UPGRADE_SOLD':
      return t.build;
    case 'MONEY':
      return e.payload.from !== null && e.payload.to !== null ? t.rent : 0;
    case 'CARD_DRAWN':
    case 'GLOBAL_DRAWN':
      return t.card;
    default:
      return 0;
  }
}

export interface PlayedEvent {
  readonly seq: number;
  readonly event: GameEvent;
  /** How long the view has for it, after mode and catch-up speed. */
  readonly durationMs: number;
}

export interface QueueListener {
  readonly onPlay: (played: PlayedEvent) => void;
  /**
   * The queue dropped what it had: the view jumps to the latest server state. `dropped` are those events in order
   * (UI re-audit r9 M2, З426: the journal still writes their lines).
   */
  readonly onJump: (dropped: readonly DroppedEvent[]) => void;
  /** Nothing left to play: the view settles on the latest server state. */
  readonly onIdle: () => void;
}

interface Item {
  readonly seq: number;
  readonly event: GameEvent;
}

/** An event the queue dropped without playing it. */
export type DroppedEvent = Item;

/** Turns behind before the queue plays ×2, and before it jumps to the final state. */
export const FAST_FORWARD_TURNS = 1;
export const JUMP_TURNS = 2;

export class EventQueue {
  private readonly listener: QueueListener;
  private readonly items: Item[] = [];
  private mode: MotionMode;
  private busyUntil = 0;
  private idle = true;
  /** Last seq taken in; a repeat of a whole message (rejoin) is not played twice. */
  private lastSeq = -1;
  /** Time factor per event (others' turns play ×0.7, #88); 1 when not given. */
  private readonly factor: (e: GameEvent) => number;
  /** Duration of an event in the current mode (the motion table of #89); without it, the base table × mode factor. */
  private readonly durationOf: ((e: GameEvent) => number) | null;

  constructor(
    listener: QueueListener,
    mode: MotionMode = 'normal',
    factor: (e: GameEvent) => number = () => 1,
    durationOf: ((e: GameEvent) => number) | null = null,
  ) {
    this.listener = listener;
    this.mode = mode;
    this.factor = factor;
    this.durationOf = durationOf;
  }

  setMode(mode: MotionMode): void {
    this.mode = mode;
  }

  /**
   * One `events` message. Messages of one action share a seq when split (MAX_EVENTS_PER_MESSAGE); an older seq is a
   * repeat and is ignored. Kinds this client does not know are skipped (protocol: `WireEvent` stays generic).
   */
  push(seq: number, events: readonly WireEvent[]): void {
    if (seq < this.lastSeq) return;
    this.lastSeq = seq;
    for (const raw of events) {
      const parsed = ProjectedEvent.safeParse(raw);
      if (parsed.success) this.items.push({ seq, event: parsed.data });
    }
  }

  /**
   * A full state replaced everything (join, rejoin, restore): nothing queued is worth playing. After a server restore
   * the match may stand at a lower seq than the events already seen (D167 rollback), so the repeat guard starts over:
   * the room never resends events on rejoin, every later message is new.
   */
  reset(): void {
    this.items.length = 0;
    this.lastSeq = -1;
    this.busyUntil = 0;
    this.idle = true;
  }

  /** Nothing queued and nothing playing. */
  get isIdle(): boolean {
    return this.idle && this.items.length === 0;
  }

  get pending(): number {
    return this.items.length;
  }

  /** Turns the queue is behind: turn starts still waiting to play. */
  turnsBehind(): number {
    return this.items.filter((i) => i.event.type === 'TURN_STARTED').length;
  }

  /**
   * Skip (#88): everything queued plays now at zero duration, in order, so the view lands on the final state; the
   * next event pushed plays normally.
   */
  flush(nowMs: number): void {
    this.busyUntil = nowMs;
    while (this.items.length > 0) {
      const item = this.items.shift() as Item;
      this.idle = false;
      this.listener.onPlay({ seq: item.seq, event: item.event, durationMs: 0 });
    }
  }

  update(nowMs: number): void {
    if (this.turnsBehind() > JUMP_TURNS) {
      const dropped = this.items.splice(0);
      this.busyUntil = nowMs;
      this.listener.onJump(dropped);
    }
    while (this.items.length > 0 && nowMs >= this.busyUntil) {
      const item = this.items.shift() as Item;
      const speed = this.turnsBehind() > FAST_FORWARD_TURNS ? 2 : 1;
      const modeFactor = this.mode === 'off' ? 0 : this.mode === 'fast' ? FAST : 1;
      const base =
        this.durationOf === null
          ? baseDurationMs(item.event) * modeFactor
          : this.durationOf(item.event);
      const durationMs = Math.round((base * this.factor(item.event)) / speed);
      this.idle = false;
      this.busyUntil = Math.max(this.busyUntil, nowMs) + durationMs;
      this.listener.onPlay({ seq: item.seq, event: item.event, durationMs });
    }
    if (this.items.length === 0 && nowMs >= this.busyUntil && !this.idle) {
      this.idle = true;
      this.listener.onIdle();
    }
  }
}
