import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  announcedFrom,
  checkFlyConfig,
  currentBuild,
  issueBody,
  issueTitle,
  judgeBill,
  machinesToDestroy,
  monthMarker,
  parseBudget,
  parseFlyToml,
  parseMachines,
  usageCents,
} from './cost.ts';

const root = new URL('../../../../', import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, root), 'utf8');
const budget = parseBudget(JSON.parse(read('ops/budget.json')));
const repoToml = read('fly.toml');

describe('ops/budget.json', () => {
  it('holds the caps of spec 73 and no budget numbers until #71', () => {
    expect(budget.maxMachines).toBe(2);
    expect(budget.allowedVmSizes).toEqual(['shared-cpu-1x', 'shared-cpu-2x']);
    expect(budget.maxMemoryMb).toBe(2048);
    expect(budget.monthly).toEqual({ fly: null, neon: null, cloudflare: null });
  });

  it('rejects a file of the wrong shape', () => {
    expect(() =>
      parseBudget({ currency: 'USD', monthly: { fly: -1, neon: null, cloudflare: null } }),
    ).toThrow();
    expect(() => parseBudget({})).toThrow();
  });
});

describe('fly.toml caps', () => {
  const check = (toml: string): string[] => checkFlyConfig(parseFlyToml(toml), budget);

  it("passes the repo's fly.toml", () => {
    expect(check(repoToml)).toEqual([]);
    expect(parseFlyToml(repoToml)).toMatchObject({
      primaryRegion: 'fra',
      regions: ['fra'],
      vms: [{ size: 'shared-cpu-2x', memoryMb: 1024 }],
      machineCounts: [1],
    });
  });

  it('fails on 3 machines', () => {
    const toml = repoToml.replace('min_machines_running = 1', 'min_machines_running = 3');
    expect(check(toml)).toEqual(['asks for 3 machines, the cap is 2']);
  });

  it('fails on performance-8x', () => {
    const toml = repoToml.replace("size = 'shared-cpu-2x'", "size = 'performance-8x'");
    expect(check(toml)).toEqual(['VM size performance-8x is not in shared-cpu-1x, shared-cpu-2x']);
  });

  it('fails on 4 GB, in either spelling', () => {
    expect(check(repoToml.replace("memory = '1gb'", "memory = '4gb'"))).toEqual([
      'VM memory 4096 MB is above 2048 MB',
    ]);
    expect(check(repoToml.replace("memory = '1gb'", 'memory_mb = 4096'))).toEqual([
      'VM memory 4096 MB is above 2048 MB',
    ]);
  });

  it('fails on two regions', () => {
    const toml = repoToml.replace(
      "primary_region = 'fra'",
      "primary_region = 'fra'\nregions = ['fra', 'waw']",
    );
    expect(check(toml)).toEqual(['more than one region: fra, waw']);
  });

  it('fails without a [[vm]] section and on unreadable memory', () => {
    const noVm = repoToml.slice(0, repoToml.indexOf('[[vm]]'));
    expect(check(noVm)).toEqual([
      "no [[vm]] section: the size would be Fly's default, not a capped one",
    ]);
    expect(check(repoToml.replace("memory = '1gb'", "memory = 'lots'"))).toEqual([
      'VM memory (unreadable) MB is above 2048 MB',
    ]);
  });

  it('ignores comments', () => {
    expect(check(repoToml + '\n# min_machines_running = 9\n')).toEqual([]);
  });
});

describe('budget math', () => {
  // Budget 100 units; usage in cents.
  it.each([
    [0, 0, []],
    [4990, 4990, []],
    [5000, 5000, [50]],
    [8000, 8000, [50, 80]],
    [10000, 10000, [50, 80, 100]],
    [15000, 15000, [50, 80, 100, 150]],
  ] as const)('usage %i cents of 100 → %i bp, reached %j', (usage, bp, reached) => {
    const v = judgeBill(usage, 100, []);
    expect(v.shareBp).toBe(bp);
    expect(v.reached).toEqual(reached);
    expect(v.announce).toEqual(reached);
    expect(v.scaleDown).toBe(reached.includes(150 as never));
  });

  it('only reports usage without a budget', () => {
    expect(judgeBill(99_999, null, [])).toEqual({
      shareBp: null,
      reached: [],
      announce: [],
      scaleDown: false,
    });
    expect(judgeBill(99_999, 0, []).scaleDown).toBe(false);
  });

  it('announces each threshold once per month, state kept in the issue body', () => {
    const first = judgeBill(8100, 100, []);
    const body = issueBody('2026-12', 8100, first, 100, 'USD', []);
    expect(body).toContain(monthMarker('2026-12'));
    expect(announcedFrom(body)).toEqual([50, 80]);
    expect(judgeBill(9000, 100, announcedFrom(body)).announce).toEqual([]);
    const later = judgeBill(10_500, 100, announcedFrom(body));
    expect(later.announce).toEqual([100]);
    expect(
      announcedFrom(issueBody('2026-12', 10_500, later, 100, 'USD', announcedFrom(body))),
    ).toEqual([50, 80, 100]);
    expect(announcedFrom(null)).toEqual([]);
    expect(announcedFrom('no marker')).toEqual([]);
  });

  it('titles the issue with the highest threshold reached', () => {
    expect(issueTitle('2026-12', judgeBill(8100, 100, []))).toBe('Hosting budget: 80% of 2026-12');
    expect(issueBody('2026-12', 15_000, judgeBill(15_000, 100, []), 100, 'USD', [])).toContain(
      'scaled the app to 1',
    );
  });
});

describe('fly billing usage --json', () => {
  it('reads the recorded fixture', () => {
    expect(usageCents(JSON.parse(read('ops/fixtures/billing-usage.json')))).toBe(3125);
  });

  it('reads a total in cents or in units', () => {
    expect(usageCents({ total_cents: 1234 })).toBe(1234);
    expect(usageCents({ amount: 12.5 })).toBe(1250);
    expect(usageCents({ totalAmount: '0.07' })).toBe(7);
  });

  it('fails loudly on an unknown shape', () => {
    expect(() => usageCents({ items: [] })).toThrow(/no total found \(keys: items\)/);
    expect(() => usageCents({ total: 'n/a' })).toThrow();
  });
});

describe('machine cleanup', () => {
  const machines = parseMachines(JSON.parse(read('ops/fixtures/machines.json')));
  const ids = (list: readonly { id: string }[]): string[] => list.map((m) => m.id);

  it('takes the current release from the newest machine', () => {
    expect(currentBuild(machines)).toBe('bbbbbbb');
  });

  it('hourly destroys only stopped machines of an old image', () => {
    expect(ids(machinesToDestroy(machines, 'hourly'))).toEqual(['91857d3e7c2d68']);
  });

  it('scale-down destroys every machine of an old image, never the current release', () => {
    expect(ids(machinesToDestroy(machines, 'scaleDown'))).toEqual([
      '3d8d9016b14e89',
      '91857d3e7c2d68',
    ]);
  });

  it('keeps a stopped new release while an old machine still drains', () => {
    const newStopped = machines.map((m) =>
      m.build === 'bbbbbbb' ? { ...m, state: 'stopped' } : m,
    );
    expect(currentBuild(newStopped)).toBe('bbbbbbb');
    expect(ids(machinesToDestroy(newStopped, 'hourly'))).toEqual(['91857d3e7c2d68']);
  });

  it('never destroys the newest machine', () => {
    // Mid-deploy: the clone still carries the old build and is stopped while it restarts.
    const clone = {
      id: 'clone',
      state: 'stopped',
      createdAt: '2026-12-18T00:00:00Z',
      build: 'aaaaaaa',
    };
    const list = [...machines, clone];
    expect(currentBuild(list)).toBe('aaaaaaa');
    expect(ids(machinesToDestroy(list, 'hourly'))).not.toContain('clone');
    expect(ids(machinesToDestroy(list, 'scaleDown'))).not.toContain('clone');
  });

  it('skips machines in a transitional state and counts a missing build as old', () => {
    const list = [
      ...machines,
      { id: 'moving', state: 'replacing', createdAt: '2026-12-01T00:00:00Z', build: 'aaaaaaa' },
      { id: 'nobuild', state: 'stopped', createdAt: '2026-12-01T00:00:00Z', build: null },
    ];
    expect(ids(machinesToDestroy(list, 'scaleDown'))).not.toContain('moving');
    expect(ids(machinesToDestroy(list, 'hourly'))).toContain('nobuild');
  });

  it('destroys nothing when the current release is unknown', () => {
    const noBuild = machines.map((m) => ({ ...m, build: null }));
    expect(machinesToDestroy(noBuild, 'hourly')).toEqual([]);
    expect(machinesToDestroy([], 'scaleDown')).toEqual([]);
  });

  it('rejects output that is not a list', () => {
    expect(() => parseMachines({ machines: [] })).toThrow();
  });
});
