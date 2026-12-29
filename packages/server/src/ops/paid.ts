/**
 * What the game really costs (З891): fixed prices from ops/costs.json and the backup storage in R2, whose size is
 * measured. Two meters are judged at 50/80/100%: the monthly total against the budget, and the storage against its
 * free allowance, which needs no budget. Pure; the script reads the file and writes the issues.
 */
export interface Costs {
  readonly currency: string;
  /** Whole month, currency units; null = not set yet by Pasha (#71). */
  readonly monthlyBudget: number | null;
  /** Prices per month; null = not known yet. */
  readonly fixed: readonly { readonly name: string; readonly monthly: number | null }[];
  readonly backupStorage: { readonly freeGb: number; readonly perGbMonth: number };
}

const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

export function parseCosts(json: unknown): Costs {
  const c = json as Partial<Costs>;
  if (
    typeof c.currency !== 'string' ||
    !(c.monthlyBudget === null || (isAmount(c.monthlyBudget) && c.monthlyBudget > 0)) ||
    !Array.isArray(c.fixed) ||
    !c.fixed.every(
      (f: Partial<Costs['fixed'][number]>) =>
        typeof f.name === 'string' && (f.monthly === null || isAmount(f.monthly)),
    ) ||
    !isAmount(c.backupStorage?.freeGb) ||
    c.backupStorage.freeGb === 0 ||
    !isAmount(c.backupStorage.perGbMonth)
  )
    throw new Error('ops/costs.json does not have the shape of docs/ops/costs.md');
  return c as Costs;
}

export const LEVELS = [50, 80, 100] as const;

export interface Meter {
  readonly key: 'total' | 'backup-storage';
  readonly title: string;
  readonly used: number;
  readonly limit: number;
  readonly unit: string;
}

export interface PaidReport {
  readonly meters: readonly Meter[];
  /** What is not watched yet, and why. */
  readonly missing: readonly string[];
  /** Known prices added up; a lower bound while a price is missing. */
  readonly total: number;
}

const GB = 1e9;

export function paidReport(costs: Costs, backupBytes: number): PaidReport {
  const gb = backupBytes / GB;
  const { freeGb, perGbMonth } = costs.backupStorage;
  // R2 bills in USD and rounds up to whole GB; counted 1:1, a dollar being worth less than a euro.
  const storage = Math.ceil(Math.max(0, gb - freeGb)) * perGbMonth;
  const total = costs.fixed.reduce((sum, f) => sum + (f.monthly ?? 0), storage);
  const meters: Meter[] = [
    { key: 'backup-storage', title: 'Backup storage', used: gb, limit: freeGb, unit: 'GB (free)' },
  ];
  if (costs.monthlyBudget !== null)
    meters.unshift({
      key: 'total',
      title: 'Monthly costs',
      used: total,
      limit: costs.monthlyBudget,
      unit: costs.currency,
    });
  const missing = costs.fixed
    .filter((f) => f.monthly === null)
    .map((f) => `the price of «${f.name}» is not known, it is not in the total`);
  if (costs.monthlyBudget === null)
    missing.unshift('the monthly budget is not set, so no alert on the total can fire');
  return { meters, missing, total };
}

// The rounding takes away the float dust: 8.8 of 11 is 80%, not 79.99….
export const share = (m: Meter): number => Math.floor(Math.round((m.used * 1e6) / m.limit) / 1e4);

export const reachedLevels = (m: Meter): number[] => LEVELS.filter((l) => share(m) >= l);

/** One issue per meter, found by this marker: the title changes with the level. */
export const meterMarker = (m: Meter): string => `<!-- meter: ${m.key} -->`;

/** Levels the issue has told about. */
export function toldLevels(body: string | null): number[] {
  const list = /<!-- told: ([\d,]*) -->/.exec(body ?? '')?.[1] ?? '';
  return list === '' ? [] : list.split(',').map(Number);
}

/** Points below a level at which it counts as left; a size that swings around a level must not tell it every day. */
const LEFT_BY = 5;

/** What the issue remembers from now on: the levels reached and the ones told before and not left yet. */
export const keptLevels = (m: Meter, told: readonly number[]): number[] => {
  const reached = reachedLevels(m);
  return LEVELS.filter((l) => reached.includes(l) || (told.includes(l) && share(m) > l - LEFT_BY));
};

export const meterTitle = (m: Meter): string =>
  `${m.title}: ${share(m)}% of ${m.key === 'total' ? 'the budget' : 'the free space'}`;

export function meterBody(m: Meter, told: readonly number[] = []): string {
  return [
    `${m.title}: ${m.used.toFixed(2)} of ${m.limit} ${m.unit} (${share(m)}%). Alerts at ${LEVELS.join(', ')}%.`,
    '',
    'What counts and what to do: docs/ops/costs.md.',
    meterMarker(m),
    `<!-- told: ${keptLevels(m, told).join(',')} -->`,
  ].join('\n');
}

export function markdown(r: PaidReport, currency: string): string {
  return [
    '# What the game costs',
    '',
    `Known costs: ${r.total.toFixed(2)} ${currency} a month.`,
    '',
    '| Watched | Now | Limit | Share |',
    '| --- | --- | --- | --- |',
    ...r.meters.map(
      (m) => `| ${m.title} | ${m.used.toFixed(2)} | ${m.limit} ${m.unit} | ${share(m)}% |`,
    ),
    '',
    ...r.missing.map((x) => `- Not watched: ${x}.`),
    '',
  ].join('\n');
}
