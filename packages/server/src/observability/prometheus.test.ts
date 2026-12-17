/** Prometheus exporter (#74 decision 3): names, values, low cardinality, the internal HTTP route. */
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { metrics } from '../metrics.ts';
import {
  createExporter,
  type Exporter,
  METRICS_PATH,
  type RoomView,
  serveMetrics,
} from './prometheus.ts';

/** `name{labels} value` → value; undefined when the series is missing. */
function sample(text: string, series: string): number | undefined {
  for (const line of text.split('\n')) {
    if (line.startsWith('#')) continue;
    const i = line.lastIndexOf(' ');
    if (line.slice(0, i) === series) return Number(line.slice(i + 1));
  }
  return undefined;
}

const open: Exporter[] = [];
function exporter(rooms: RoomView[] = [], defaults = false): Exporter {
  const e = createExporter(() => rooms, defaults);
  open.push(e);
  return e;
}
afterEach(() => {
  for (const e of open.splice(0)) e.close();
});

describe('metrics exporter (#74)', () => {
  it('room gauges count live rooms by phase and their sockets', async () => {
    const text = await exporter([
      { phase: 'waiting', clients: 1 },
      { phase: 'playing', clients: 3 },
      { phase: 'playing', clients: 2 },
      { phase: 'finished', clients: 0 },
    ]).registry.metrics();
    expect(sample(text, 'rooms_active{phase="waiting"}')).toBe(1);
    expect(sample(text, 'rooms_active{phase="playing"}')).toBe(2);
    expect(sample(text, 'rooms_active{phase="finished"}')).toBe(1);
    expect(sample(text, 'matches_active')).toBe(2);
    expect(sample(text, 'clients_connected')).toBe(6);
  });

  it('latency histograms are fed by the summaries, in seconds', async () => {
    const e = exporter();
    metrics.actionLatencyMs.observe(3);
    metrics.actionLatencyMs.observe(80);
    metrics.journalWriteMs.observe(30);
    const text = await e.registry.metrics();
    expect(sample(text, 'action_latency_seconds_count')).toBe(2);
    expect(sample(text, 'action_latency_seconds_bucket{le="0.005"}')).toBe(1);
    expect(sample(text, 'action_latency_seconds_bucket{le="0.1"}')).toBe(2);
    expect(sample(text, 'action_latency_seconds_sum')).toBeCloseTo(0.083, 6);
    expect(sample(text, 'journal_write_seconds_count')).toBe(1);
    // A closed exporter no longer listens.
    e.close();
    metrics.actionLatencyMs.observe(1);
    expect(sample(await e.registry.metrics(), 'action_latency_seconds_count')).toBe(2);
  });

  it('counters and gauges mirror metrics.ts', async () => {
    const before = {
      sdk: metrics.reconnects.get('sdk'),
      room: metrics.rateLimited.get('room'),
      noHumans: metrics.matchesFinished.get('no_humans'),
      inactive: metrics.substitutions.get('inactive'),
      conflicts: metrics.journalConflicts.value,
    };
    metrics.reconnects.inc('sdk');
    metrics.rateLimited.inc('room', 2);
    metrics.matchesFinished.inc('no_humans');
    metrics.substitutions.inc('inactive');
    metrics.journalConflicts.inc();
    metrics.journalQueueDepth.set(7);
    metrics.journalOldestUnwrittenMs.set(1500);
    metrics.storagePausedMatches.set(1);
    const text = await exporter().registry.metrics();
    expect(sample(text, 'reconnects_total{kind="sdk"}')).toBe(before.sdk + 1);
    expect(sample(text, 'rate_limited_total{what="room"}')).toBe(before.room + 2);
    expect(sample(text, 'matches_finished_total{how="no_humans"}')).toBe(before.noHumans + 1);
    expect(sample(text, 'substitutions_total{reason="inactive"}')).toBe(before.inactive + 1);
    expect(sample(text, 'journal_conflicts_total')).toBe(before.conflicts + 1);
    expect(sample(text, 'journal_queue_depth')).toBe(7);
    expect(sample(text, 'journal_oldest_unwritten_seconds')).toBe(1.5);
    expect(sample(text, 'storage_paused_matches')).toBe(1);
    metrics.journalQueueDepth.set(0);
    metrics.journalOldestUnwrittenMs.set(0);
    metrics.storagePausedMatches.set(0);
  });

  it('labels stay low-cardinality: only the fixed label names, no ids', async () => {
    metrics.reconnects.inc('rejoin');
    const text = await exporter([{ phase: 'playing', clients: 1 }], true).registry.metrics();
    const allowed = new Set(['phase', 'kind', 'reason', 'what', 'how', 'le']);
    const ours = text
      .split('\n')
      .filter((l) => !l.startsWith('#') && !l.startsWith('nodejs_') && !l.startsWith('process_'));
    for (const line of ours) {
      for (const m of line.matchAll(/([a-z_]+)="/g)) expect(allowed).toContain(m[1]);
    }
    // Default process metrics (CPU, memory, event-loop lag) are there.
    expect(text).toContain('nodejs_eventloop_lag_p99_seconds');
    expect(text).toContain('process_resident_memory_bytes');
  });

  it('serves GET /metrics on its own port and nothing else', async () => {
    const http = await serveMetrics(exporter([{ phase: 'waiting', clients: 0 }]), 0, '127.0.0.1');
    try {
      const { port } = http.address() as AddressInfo;
      const base = `http://127.0.0.1:${port}`;
      const ok = await fetch(`${base}${METRICS_PATH}`);
      expect(ok.status).toBe(200);
      expect(ok.headers.get('content-type')).toContain('text/plain');
      expect(await ok.text()).toContain('rooms_active{phase="waiting"} 1');
      expect((await fetch(`${base}/healthz`)).status).toBe(404);
      expect((await fetch(`${base}${METRICS_PATH}`, { method: 'POST' })).status).toBe(404);
    } finally {
      await new Promise((r) => http.close(r));
    }
  });
});
