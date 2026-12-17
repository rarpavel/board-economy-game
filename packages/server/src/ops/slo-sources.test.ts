import { describe, expect, it } from 'vitest';
import { lastFullWeeks } from './slo.ts';
import { parseUptimeStats, readWeek, type SourceConfig } from './slo-sources.ts';

function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error('missing');
  return v;
}

const WEEK = must(lastFullWeeks(Date.parse('2027-03-03T12:00:00Z'), 1)[0]);

describe('Sentry uptime-stats', () => {
  it('a bucket with any failure is down; empty buckets carry no checks', () => {
    const b = parseUptimeStats(
      {
        '7': [
          [100, { success: 1, failure: 0 }],
          [160, { success: 0, failure: 1 }],
          [220, { success: 0, failure_incident: 1 }],
          [280, {}],
        ],
      },
      '7',
      60_000,
    );
    expect(b.map((x) => [x.at, x.checks, x.failed])).toEqual([
      [100_000, 1, false],
      [160_000, 1, true],
      [220_000, 1, true],
      [280_000, 0, false],
    ]);
    expect(parseUptimeStats({}, '7', 60_000)).toEqual([]);
  });
});

describe('readWeek', () => {
  it('asks Fly and Sentry read-only and maps the answers', async () => {
    const seen: { url: URL; auth: string | null }[] = [];
    const fake: typeof fetch = (input, init) => {
      const url = new URL(String(input));
      seen.push({ url, auth: new Headers(init?.headers).get('authorization') });
      const json = (v: unknown) => Promise.resolve(new Response(JSON.stringify(v)));
      const q = url.searchParams.get('query') ?? '';
      if (url.pathname.endsWith('/query_range'))
        return json({
          data: {
            result: [
              {
                metric: {},
                values: [
                  [1, '0.3'],
                  [2, 'NaN'],
                ],
              },
            ],
          },
        });
      if (q.includes('matches_finished_total'))
        return json({
          data: {
            result: [
              { metric: { how: 'normal' }, value: [1, '90.4'] },
              { metric: { how: 'abandoned' }, value: [1, '1'] },
            ],
          },
        });
      if (url.pathname.endsWith('/query'))
        return json({ data: { result: [{ metric: {}, value: [1, '0.042'] }] } });
      if (url.pathname.endsWith('/uptime-stats/'))
        return json({ '7': [[WEEK.start / 1000, { success: 1 }]] });
      return json({ data: [{ 'count()': 3 }] });
    };
    const c: SourceConfig = {
      flyOrg: 'org',
      flyApp: 'rollisle',
      flyToken: 'tok',
      sentryOrg: 'so',
      sentryToken: 'st',
      uptimeMonitorId: '7',
      clientProject: 'web',
      crashQuery: 'boundary:react',
      planned: [{ from: 0, to: 1 }],
      fetch: fake,
    };
    const w = await readWeek(c, WEEK);
    expect(w.finished).toEqual({ normal: 90, noHumans: 0, abandoned: 1 });
    expect(w.actionP95S).toBe(0.042);
    expect(w.p95Series).toEqual([0.3, null]);
    expect(w.uptime).toHaveLength(1);
    expect(w.clientCrashes).toBe(3);
    expect(w.planned).toEqual([]);
    expect(seen.every((s) => s.auth === 'FlyV1 tok' || s.auth === 'Bearer st')).toBe(true);
    expect(
      seen.find((s) => s.url.pathname.endsWith('/events/'))?.url.searchParams.get('query'),
    ).toBe('project:web boundary:react');
    expect(seen[0]?.url.searchParams.get('query')).toContain('app="rollisle"');
  });
});
