/**
 * Cost controls (#73, D80): Fly has no spend limit, so the repo caps what fly.toml may ask for, judges this month's
 * bill against ops/budget.json every day, and picks the machines that cleanup may destroy. Pure functions; the CLIs
 * in packages/server/scripts read files and call flyctl.
 */

export interface Budget {
  readonly currency: string;
  /** Monthly budgets per provider in whole currency units; null = not set yet (#71): usage is reported only. */
  readonly monthly: {
    readonly fly: number | null;
    readonly neon: number | null;
    readonly cloudflare: number | null;
  };
  readonly maxMachines: number;
  readonly allowedVmSizes: readonly string[];
  readonly maxMemoryMb: number;
}

export function parseBudget(json: unknown): Budget {
  const b = json as Partial<Budget>;
  const okNum = (v: unknown): v is number | null => v === null || (typeof v === 'number' && v >= 0);
  if (
    typeof b.currency !== 'string' ||
    b.monthly === undefined ||
    !okNum(b.monthly.fly) ||
    !okNum(b.monthly.neon) ||
    !okNum(b.monthly.cloudflare) ||
    typeof b.maxMachines !== 'number' ||
    !Array.isArray(b.allowedVmSizes) ||
    typeof b.maxMemoryMb !== 'number'
  )
    throw new Error('ops/budget.json does not match the shape of spec 73 decision 1');
  return b as Budget;
}

// ---- Static caps on fly.toml (decision 2) ----

export interface FlyConfig {
  readonly primaryRegion: string | null;
  /** Every region named anywhere (primary_region, regions = [...]). */
  readonly regions: readonly string[];
  readonly vms: readonly { readonly size: string | null; readonly memoryMb: number | null }[];
  /** Largest machine count fly.toml asks for (min_machines_running, max_machines_running). */
  readonly machineCounts: readonly number[];
}

function memoryMb(v: string): number | null {
  const m = /^(\d+)\s*(gb|mb)?$/i.exec(v.trim());
  if (m === null) return null;
  const n = Number(m[1]);
  return (m[2] ?? 'mb').toLowerCase() === 'gb' ? n * 1024 : n;
}

const unquote = (v: string): string => v.trim().replace(/^['"]|['"]$/g, '');

/** Reads the keys the caps need from fly.toml (a line reader, enough for the flat keys Fly uses). */
export function parseFlyToml(text: string): FlyConfig {
  let section = '';
  let primaryRegion: string | null = null;
  const regions: string[] = [];
  const vms: { size: string | null; memoryMb: number | null }[] = [];
  const machineCounts: number[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/#.*$/, '').trim();
    if (line === '') continue;
    const sec = /^\[\[?([^\]]+)\]\]?$/.exec(line);
    if (sec !== null) {
      section = (sec[1] ?? '').trim();
      if (line.startsWith('[[') && section === 'vm') vms.push({ size: null, memoryMb: null });
      continue;
    }
    const kv = /^([\w.-]+)\s*=\s*(.+)$/.exec(line);
    if (kv === null) continue;
    const key = kv[1] ?? '';
    const value = kv[2] ?? '';
    if (section === '' && key === 'primary_region') {
      primaryRegion = unquote(value);
      regions.push(primaryRegion);
    } else if (key === 'regions' || key === 'region') {
      for (const r of value.replace(/[[\]]/g, '').split(','))
        if (unquote(r) !== '') regions.push(unquote(r));
    } else if (
      key === 'min_machines_running' ||
      key === 'max_machines_running' ||
      key === 'count'
    ) {
      machineCounts.push(Number(value));
    } else if (section === 'vm') {
      const vm = vms[vms.length - 1];
      if (vm === undefined) continue;
      if (key === 'size') vm.size = unquote(value);
      if (key === 'memory') vm.memoryMb = memoryMb(unquote(value));
      if (key === 'memory_mb') vm.memoryMb = Number(value);
    }
  }
  return { primaryRegion, regions: [...new Set(regions)], vms, machineCounts };
}

/** Every way fly.toml breaks the caps; empty = within them. */
export function checkFlyConfig(c: FlyConfig, b: Budget): string[] {
  const problems: string[] = [];
  if (c.regions.length > 1) problems.push(`more than one region: ${c.regions.join(', ')}`);
  for (const n of c.machineCounts)
    if (!(n <= b.maxMachines)) problems.push(`asks for ${n} machines, the cap is ${b.maxMachines}`);
  if (c.vms.length === 0)
    problems.push("no [[vm]] section: the size would be Fly's default, not a capped one");
  for (const vm of c.vms) {
    if (vm.size === null || !b.allowedVmSizes.includes(vm.size))
      problems.push(`VM size ${vm.size ?? '(none)'} is not in ${b.allowedVmSizes.join(', ')}`);
    if (vm.memoryMb === null || vm.memoryMb > b.maxMemoryMb)
      problems.push(`VM memory ${vm.memoryMb ?? '(unreadable)'} MB is above ${b.maxMemoryMb} MB`);
  }
  return problems;
}

// ---- Daily bill check (decision 3) ----

export const THRESHOLDS = [50, 80, 100, 150] as const;
export type Threshold = (typeof THRESHOLDS)[number];

/**
 * This month's Fly usage in cents from `fly billing usage --json`. flyctl documents the command but not its JSON,
 * so this is the one place that reads it: a top-level total in cents or in currency units, else it throws (the
 * workflow then opens «Cost check broken» instead of going quiet).
 */
export function usageCents(json: unknown): number {
  const o = json as Record<string, unknown>;
  for (const k of ['total_cents', 'totalCents', 'amount_cents', 'amountCents']) {
    const v = o[k];
    if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v);
  }
  for (const k of ['total', 'total_amount', 'totalAmount', 'amount']) {
    const v = o[k];
    if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v * 100);
    if (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v)) return Math.round(Number(v) * 100);
  }
  throw new Error(
    'fly billing usage --json: no total found (keys: ' + Object.keys(o).join(', ') + ')',
  );
}

export interface BillVerdict {
  /** Share of the monthly budget in basis points; null without a budget. */
  readonly shareBp: number | null;
  /** Thresholds reached this month, highest last. */
  readonly reached: readonly Threshold[];
  /** Reached and not announced yet this month. */
  readonly announce: readonly Threshold[];
  /** 150% reached: scale down (D80). */
  readonly scaleDown: boolean;
}

export function judgeBill(
  usage: number,
  budgetUnits: number | null,
  announced: readonly number[],
): BillVerdict {
  if (budgetUnits === null || budgetUnits <= 0)
    return { shareBp: null, reached: [], announce: [], scaleDown: false };
  const shareBp = Math.floor((usage * 100) / budgetUnits); // usage in cents, budget in units → bp
  const reached = THRESHOLDS.filter((t) => shareBp >= t * 100);
  return {
    shareBp,
    reached,
    announce: reached.filter((t) => !announced.includes(t)),
    scaleDown: reached.includes(150),
  };
}

/** One issue per month (spec 73 decision 3); the title carries the highest threshold reached. */
export function issueTitle(month: string, v: BillVerdict): string {
  const top = v.reached[v.reached.length - 1];
  return `Hosting budget: ${top ?? 0}% of ${month}`;
}

/** The monthly issue is found by this marker, not by its title (the title changes with the threshold). */
export const monthMarker = (month: string): string => `<!-- month: ${month} -->`;

/** Thresholds already announced this month, kept in the monthly issue body. */
export function announcedFrom(body: string | null): number[] {
  const m = /<!-- announced: ([\d,]*) -->/.exec(body ?? '');
  return m === null || m[1] === '' ? [] : (m[1] ?? '').split(',').map(Number);
}

export function issueBody(
  month: string,
  usage: number,
  v: BillVerdict,
  budgetUnits: number,
  currency: string,
  announced: readonly number[],
): string {
  const all = [...new Set([...announced, ...v.announce])].sort((a, b) => a - b);
  const share = v.shareBp === null ? '–' : `${(v.shareBp / 100).toFixed(1)}%`;
  return [
    `Fly usage in ${month}: ${(usage / 100).toFixed(2)} ${currency} of ${budgetUnits} ${currency} (${share}).`,
    '',
    `Thresholds reached: ${v.reached.length > 0 ? v.reached.map((t) => `${t}%`).join(', ') : 'none'}.`,
    v.scaleDown
      ? '150% reached: the cost check destroyed machines of old images and scaled the app to 1 machine (D80). Matches on destroyed machines are lost.'
      : 'At 150% the cost check scales the app down to 1 machine (D80).',
    '',
    'What to do: raise the budget in ops/budget.json (and the card limit) or find what runs (docs/ops/costs.md).',
    monthMarker(month),
    `<!-- announced: ${all.join(',')} -->`,
  ].join('\n');
}

// ---- Machine cleanup (decisions 3–4) ----

export interface Machine {
  readonly id: string;
  readonly state: string;
  readonly createdAt: string;
  /** SERVER_BUILD of the machine (the commit its image carries, scripts/deploy-server.sh). */
  readonly build: string | null;
}

/** `fly machines list --json`: the Machines API objects. */
export function parseMachines(json: unknown): Machine[] {
  if (!Array.isArray(json)) throw new Error('fly machines list --json: expected an array');
  return json.map((m: Record<string, unknown>) => {
    const config = (m['config'] ?? {}) as { env?: Record<string, string> };
    return {
      id: String(m['id']),
      state: String(m['state']),
      createdAt: String(m['created_at'] ?? ''),
      build: config.env?.['SERVER_BUILD'] ?? null,
    };
  });
}

/**
 * The current release: the build of the newest machine that is not destroyed, in any state. A drain deploy clones
 * the new machine last, so it is the newest even while it restarts or after it stopped; judging by started machines
 * only would call a stopped new release «old» while an old machine is still draining.
 */
export function currentBuild(machines: readonly Machine[]): string | null {
  return newest(machines)?.build ?? null;
}

const GONE = new Set(['destroyed', 'destroying']);
/** States a machine can be destroyed from; transitional ones (created, replacing, …) wait for the next run. */
const SETTLED = new Set(['started', 'stopped', 'suspended']);

function newest(machines: readonly Machine[]): Machine | undefined {
  return machines
    .filter((m) => !GONE.has(m.state))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

/**
 * Machines cleanup may destroy. Hourly: only stopped machines of an old build (left by drains). Scale-down (150%):
 * every settled machine of an old build. A machine without SERVER_BUILD counts as old. The newest machine is never
 * destroyed, and without a known current build nothing is.
 */
export function machinesToDestroy(
  machines: readonly Machine[],
  mode: 'hourly' | 'scaleDown',
): Machine[] {
  const top = newest(machines);
  const current = top?.build ?? null;
  if (top === undefined || current === null) return [];
  return machines.filter(
    (m) =>
      m.id !== top.id &&
      m.build !== current &&
      (mode === 'scaleDown' ? SETTLED.has(m.state) : m.state === 'stopped'),
  );
}
