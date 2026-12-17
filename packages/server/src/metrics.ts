/**
 * Process metrics as plain counters and gauges (#63); the exporter comes with observability (#74). Nothing here
 * holds game state or ids.
 */
export class Counter {
  value = 0;
  inc(n = 1): void {
    this.value += n;
  }
}

export class Gauge {
  value = 0;
  set(v: number): void {
    this.value = v;
  }
}

/** Count, sum and max of observed values, plus the last `keep` values for percentiles in tests and logs. */
export class Summary {
  count = 0;
  sum = 0;
  max = 0;
  private readonly recent: number[] = [];
  private readonly keep: number;

  constructor(keep = 1024) {
    this.keep = keep;
  }

  observe(v: number): void {
    this.count += 1;
    this.sum += v;
    this.max = Math.max(this.max, v);
    this.recent.push(v);
    if (this.recent.length > this.keep) this.recent.shift();
  }

  /** p in [0, 100] over the recent values; 0 when none. */
  percentile(p: number): number {
    if (this.recent.length === 0) return 0;
    const sorted = [...this.recent].sort((a, b) => a - b);
    const i = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
    return sorted[Math.max(0, i)] ?? 0;
  }
}

export const metrics = {
  /** Duration of one journal transaction, ms. */
  journalWriteMs: new Summary(),
  journalWrites: new Counter(),
  journalWriteErrors: new Counter(),
  journalConflicts: new Counter(),
  /** Journal entries waiting to be written, over all matches of this process. */
  journalQueueDepth: new Gauge(),
  /** Age of the oldest unwritten journal entry in this process, ms (0 = none). */
  journalOldestUnwrittenMs: new Gauge(),
  /** Matches paused because storage was down for STORAGE_PAUSE_MS. */
  storagePausedMatches: new Gauge(),
};
