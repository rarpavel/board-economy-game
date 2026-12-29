/**
 * Process metrics as plain counters and gauges (#63), exported in Prometheus format by `observability/prometheus.ts`
 * (#74). Nothing here holds game state or ids: labels are a small fixed set of words.
 */
import type { RetentionRuleName } from './retention/rules.ts';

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

/** A counter per label value (e.g. `reason`); only the values the code passes, never ids. */
export class LabeledCounter<L extends string> {
  private readonly values = new Map<L, number>();
  inc(label: L, n = 1): void {
    this.values.set(label, (this.values.get(label) ?? 0) + n);
  }
  get(label: L): number {
    return this.values.get(label) ?? 0;
  }
  entries(): [L, number][] {
    return [...this.values];
  }
}

/** Count, sum and max of observed values, plus the last `keep` values for percentiles in tests and logs. */
export class Summary {
  count = 0;
  sum = 0;
  max = 0;
  private readonly recent: number[] = [];
  private readonly keep: number;
  /** Called with every observed value (the Prometheus histogram of #74). */
  private readonly listeners: ((v: number) => void)[] = [];

  constructor(keep = 1024) {
    this.keep = keep;
  }

  observe(v: number): void {
    this.count += 1;
    this.sum += v;
    this.max = Math.max(this.max, v);
    this.recent.push(v);
    if (this.recent.length > this.keep) this.recent.shift();
    for (const l of this.listeners) l(v);
  }

  /** Every later `observe` also calls `fn`; returns the unsubscribe. */
  listen(fn: (v: number) => void): () => void {
    this.listeners.push(fn);
    return () => {
      const i = this.listeners.indexOf(fn);
      if (i >= 0) this.listeners.splice(i, 1);
    };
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
  /** Safety audit r1 C1 (D311): open player reports at the last daily check, and the age of the oldest. */
  reportsOpen: new Gauge(),
  reportsOldestOpenMs: new Gauge(),
  /** Message in → `accepted` out for an applied player action, ms (#74). */
  actionLatencyMs: new Summary(),
  /** `sdk` = Colyseus reconnection inside the window; `rejoin` = joinById after a restart or a new socket (#74). */
  reconnects: new LabeledCounter<'sdk' | 'rejoin'>(),
  /** A substitute took a human seat (#67): after a drop, or after idle turns. */
  substitutions: new LabeledCounter<'disconnect' | 'inactive'>(),
  /** Requests refused by a rate limit (#70), by what was limited. */
  rateLimited: new LabeledCounter<RateLimitedWhat>(),
  /** Matches that ended (#74): by the rules, by SYS_NO_HUMANS, or abandoned (failed or version-mismatched restore). */
  matchesFinished: new LabeledCounter<'normal' | 'no_humans' | 'abandoned'>(),
  /** New rooms refused because this process holds as many matches as it can (З880). */
  matchesRefused: new Counter(),
  /** Rows deleted by the retention runner (#122), by rule. */
  retentionDeleted: new LabeledCounter<RetentionRuleName>(),
};

export type RateLimitedWhat =
  | 'room'
  | 'sockets'
  | 'create'
  | 'spectate'
  | 'rejoin'
  | 'codeJoin'
  | 'codeMiss'
  | 'signup'
  | 'nick'
  | 'sessionClaim'
  | 'socialStart'
  | 'otp'
  | 'friendCode'
  | 'invite'
  | 'analytics'
  | 'push'
  | 'friendInvite'
  | 'safety'
  | 'friendCodeChange'
  | 'export'
  | 'ageCode'
  | 'replay';
