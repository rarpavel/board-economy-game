/**
 * Network audit r1 L4: an action tapped while the connection is down. The SDK queues it during an in-place
 * reconnect, but a rejoin (a longer drop, a server restart) starts a new connection and the tap was lost: «натиснув,
 * а нічого». The outbox keeps each action until the room answers it (`accepted` / `rejected`) and sends the young
 * ones again after a rejoin with the same client action id, so the room applies each at most once (D18).
 */
import type { ClientIntent } from '@rollisle/protocol';

/** An action older than this is not sent again: the table has moved on, and a late move would surprise. */
export const OUTBOX_MS = 20_000;

export interface OutboxEntry {
  readonly id: string;
  readonly seat: number;
  readonly action: ClientIntent;
  readonly at: number;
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

  /** The unanswered actions of `seat` young enough to send again, oldest first; the rest are dropped. */
  due(seat: number, now: number): OutboxEntry[] {
    const out: OutboxEntry[] = [];
    for (const e of [...this.entries.values()]) {
      if (e.seat !== seat || now - e.at > OUTBOX_MS) this.entries.delete(e.id);
      else out.push(e);
    }
    return out;
  }

  clear(): void {
    this.entries.clear();
  }
}
