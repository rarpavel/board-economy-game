/**
 * Prometheus exporter of the game server (spec #74 decision 3): the counters of `metrics.ts`, room gauges and the
 * default Node process metrics (CPU, memory, event-loop lag) on an internal port that is not routed publicly. Low
 * cardinality only: no match, room or user labels.
 */
import { createServer, type Server } from 'node:http';
import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from '@prometheus-io/client';
import { MATCH_CAPACITY } from '../capacity.ts';
import { metrics, type LabeledCounter, type Summary } from '../metrics.ts';

export const METRICS_PATH = '/metrics';

export type RoomPhase = 'waiting' | 'playing' | 'finished';

export interface RoomView {
  readonly phase: RoomPhase;
  readonly clients: number;
}

/** Latency buckets in seconds: the targets are p95 ≤ 100 ms and p99 ≤ 250 ms (#76). */
const LATENCY_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5];

function histogramOf(registry: Registry, name: string, help: string, source: Summary): () => void {
  const h = new Histogram({ name, help, buckets: LATENCY_BUCKETS, registers: [registry] });
  return source.listen((ms) => {
    h.observe(ms / 1000);
  });
}

function counterOf<L extends string>(
  registry: Registry,
  name: string,
  help: string,
  label: string,
  source: LabeledCounter<L>,
): void {
  new Counter({
    name,
    help,
    labelNames: [label],
    registers: [registry],
    collect() {
      this.reset();
      for (const [value, n] of source.entries()) this.inc({ [label]: value }, n);
    },
  });
}

function plainCounter(registry: Registry, name: string, help: string, read: () => number): void {
  new Counter({
    name,
    help,
    registers: [registry],
    collect() {
      this.reset();
      this.inc(read());
    },
  });
}

function gauge(registry: Registry, name: string, help: string, read: () => number): void {
  new Gauge({
    name,
    help,
    registers: [registry],
    collect() {
      this.set(read());
    },
  });
}

export interface Exporter {
  readonly registry: Registry;
  /** Stops feeding the histograms (tests build several exporters in one process). */
  close(): void;
}

/** A registry with every metric of decision 3. `rooms` lists the live rooms of this process at scrape time. */
export function createExporter(rooms: () => Iterable<RoomView>, defaults = true): Exporter {
  const registry = new Registry();
  if (defaults) collectDefaultMetrics({ register: registry });
  const unlisten = [
    histogramOf(
      registry,
      'action_latency_seconds',
      'Player action: message in to accepted out',
      metrics.actionLatencyMs,
    ),
    histogramOf(
      registry,
      'journal_write_seconds',
      'One journal transaction',
      metrics.journalWriteMs,
    ),
  ];
  new Gauge({
    name: 'rooms_active',
    help: 'Live rooms of this process by phase',
    labelNames: ['phase'],
    registers: [registry],
    collect() {
      const n: Record<RoomPhase, number> = { waiting: 0, playing: 0, finished: 0 };
      for (const r of rooms()) n[r.phase] += 1;
      for (const phase of ['waiting', 'playing', 'finished'] as const)
        this.set({ phase }, n[phase]);
    },
  });
  gauge(registry, 'matches_active', 'Matches in play on this process', () => {
    let n = 0;
    for (const r of rooms()) if (r.phase === 'playing') n += 1;
    return n;
  });
  gauge(registry, 'matches_capacity', 'Matches one process holds within the limits (#127)', () => {
    return MATCH_CAPACITY;
  });
  plainCounter(registry, 'matches_refused_total', 'New rooms refused at the capacity', () => {
    return metrics.matchesRefused.value;
  });
  gauge(registry, 'clients_connected', 'Open room sockets (players and spectators)', () => {
    let n = 0;
    for (const r of rooms()) n += r.clients;
    return n;
  });
  gauge(registry, 'journal_queue_depth', 'Journal entries waiting to be written', () => {
    return metrics.journalQueueDepth.value;
  });
  gauge(
    registry,
    'journal_oldest_unwritten_seconds',
    'Age of the oldest unwritten journal entry',
    () => metrics.journalOldestUnwrittenMs.value / 1000,
  );
  gauge(registry, 'storage_paused_matches', 'Matches paused because storage is down', () => {
    return metrics.storagePausedMatches.value;
  });
  gauge(registry, 'reports_open', 'Open player reports at the last daily check', () => {
    return metrics.reportsOpen.value;
  });
  gauge(
    registry,
    'reports_oldest_open_seconds',
    'Age of the oldest open player report at the last daily check',
    () => metrics.reportsOldestOpenMs.value / 1000,
  );
  plainCounter(registry, 'journal_write_errors_total', 'Failed journal writes', () => {
    return metrics.journalWriteErrors.value;
  });
  plainCounter(registry, 'journal_conflicts_total', 'Optimistic-lock conflicts', () => {
    return metrics.journalConflicts.value;
  });
  counterOf(
    registry,
    'reconnects_total',
    'Seat reconnects: sdk window or rejoin',
    'kind',
    metrics.reconnects,
  );
  counterOf(
    registry,
    'substitutions_total',
    'A substitute took a human seat',
    'reason',
    metrics.substitutions,
  );
  counterOf(
    registry,
    'rate_limited_total',
    'Requests refused by a rate limit',
    'what',
    metrics.rateLimited,
  );
  counterOf(
    registry,
    'matches_finished_total',
    'Matches that ended',
    'how',
    metrics.matchesFinished,
  );
  counterOf(
    registry,
    'retention_deleted_total',
    'Rows deleted by the retention runner',
    'rule',
    metrics.retentionDeleted,
  );
  return {
    registry,
    close: () => {
      for (const u of unlisten) u();
    },
  };
}

/**
 * Serves `GET /metrics` on its own port (METRICS_PORT; Fly scrapes it over the private network). Anything else is 404.
 * Resolves once listening; `host` defaults to all interfaces (IPv6 included, Fly's private network is IPv6).
 */
export async function serveMetrics(exporter: Exporter, port: number, host = '::'): Promise<Server> {
  const http = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (req.method !== 'GET' || path !== METRICS_PATH) {
      res.writeHead(404).end();
      return;
    }
    exporter.registry.metrics().then(
      (body) => {
        res.writeHead(200, {
          'content-type': exporter.registry.contentType,
          'cache-control': 'no-store',
        });
        res.end(body);
      },
      (e: unknown) => {
        console.error('metrics scrape failed', (e as Error).message);
        res.writeHead(500).end();
      },
    );
  });
  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(port, host, () => {
      http.off('error', reject);
      resolve();
    });
  });
  return http;
}
