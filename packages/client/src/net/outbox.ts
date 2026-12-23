/**
 * Network audit r1 L4: an action tapped while the connection is down. The SDK queues it during an in-place
 * reconnect, but a rejoin (a longer drop, a server restart) starts a new connection and the tap was lost: «натиснув,
 * а нічого». The outbox keeps each action until the room answers it (`accepted` / `rejected`) and sends the young
 * ones again after a rejoin with the same client action id, so the room applies each at most once (D18). Only
 * while the table still stands where the tap was made (the same state seq): once it moved on (the action landed,
 * a timer or the substitute played), a resent ROLL or BUY could act on another decision, so it is dropped.
 */
import type { ClientIntent } from '@rollisle/protocol';

/** An action older than this is not sent again: the table has moved on, and a late move would surprise. */
export const OUTBOX_MS = 20_000;

export interface OutboxEntry {
  readonly id: string;
  readonly seat: number;
  readonly action: ClientIntent;
  readonly at: number;
  /** The state seq the tap was made on. */
  readonly seq: number;
}

export class ActionOutbox {
  private readonly entries = new Map<string, OutboxEntry>();

  add(entry: OutboxEntry): void {
    this.entries.set(entry.id, entry);
  }

  /** The room answered this id. */
  settle(id: string): void {
    this.entries.delete(id);
  }

  /**
   * The unanswered actions of `seat` made on state `seq` and young enough to send again, oldest first. All entries
   * are gone afterwards: a rejoin sends them once.
   */
  due(seat: number, seq: number, now: number): OutboxEntry[] {
    const out = [...this.entries.values()].filter(
      (e) => e.seat === seat && e.seq === seq && now - e.at <= OUTBOX_MS,
    );
    this.entries.clear();
    return out;
  }

  clear(): void {
    this.entries.clear();
  }
}
