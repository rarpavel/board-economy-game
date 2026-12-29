/**
 * What the game really costs (З891): fixed prices from ops/costs.json and the backup storage in R2, whose size is
 * measured. Two meters are judged at 50/80/100%: the monthly total against the budget, and the storage against its
 * free allowance, which needs no budget. Pure; the script reads the file and writes the issues.
 */
export interface Costs {
  readonly currency: string;
  /** Whole month, currency units; null = not set yet by Pasha (#71). */
  readonly monthlyBudget: number | null;
  /** What may be spent above the agreed things; 0 = nothing. Takes the place of `monthlyBudget`. */
  readonly extraBudget?: number;
  /** Prices per month; null = not known yet. An agreed thing needs no price and never alerts. */
  readonly fixed: readonly {
    readonly name: string;
    readonly monthly?: number | null;
    readonly agreed?: boolean;
  }[];
  readonly backupStorage: { readonly freeGb: number; readonly perGbMonth: number };
}

const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

export function parseCosts(json: unknown): Costs {
  const c = json as Partial<Costs>;
  if (
    typeof c.currency !== 'string' ||
    !(c.monthlyBudget === null || (isAmount(c.monthlyBudget) && c.monthlyBudget > 0)) ||
    !(c.extraBudget === undefined || isAmount(c.extraBudget)) ||
    !Array.isArray(c.fixed) ||
    !c.fixed.every(
      (f: Partial<Costs['fixed'][number]>) =>
        typeof f.name === 'string' &&
        (f.agreed === true ||
          isAmount(f.monthly) ||
          // With a budget for extras a missing price would hide a new cost.
          (f.monthly === null && c.extraBudget === undefined)),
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
  /** Known prices added up, without the agreed things; a lower bound while a price is missing. */
  readonly total: number;
}

const GB = 1e9;

export function paidReport(costs: Costs, backupBytes: number): PaidReport {
  const gb = backupBytes / GB;
  const { freeGb, perGbMonth } = costs.backupStorage;
  // R2 bills in USD and rounds up to whole GB; counted 1:1, a dollar being worth less than a euro.
  const storage = Math.ceil(Math.max(0, gb - freeGb)) * perGbMonth;
  const counted = costs.fixed.filter((f) => f.agreed !== true);
  const total = counted.reduce((sum, f) => sum + (f.monthly ?? 0), storage);
  const meters: Meter[] = [
    { key: 'backup-storage', title: 'Backup storage', used: gb, limit: freeGb, unit: 'GB (free)' },
  ];
  const limit = costs.extraBudget ?? costs.monthlyBudget;
  if (limit !== null)
    meters.unshift({
      key: 'total',
      title: costs.extraBudget === undefined ? 'Monthly costs' : 'Extra monthly costs',
      used: total,
      limit,
      unit: costs.currency,
    });
  const missing = counted
    .filter((f) => f.monthly === null)
    .map((f) => `the price of «${f.name}» is not known, it is not in the total`);
  if (limit === null)
    missing.unshift('the monthly budget is not set, so no alert on the total can fire');
  return { meters, missing, total };
}

// The rounding takes away the float dust: 8.8 of 11 is 80%, not 79.99….
export const share = (m: Meter): number => {
  // Nothing may be spent: anything at all is the whole budget.
  if (m.limit === 0) return m.used > 0 ? 100 : 0;
  return Math.floor(Math.round((m.used * 1e6) / m.limit) / 1e4);
};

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

/**
 * What to tell now. With a budget of nothing the first cent is already the last level, so there every further
 * increase is news too.
 */
export function newLevels(m: Meter, body: string | null): number[] {
  const told = toldLevels(body);
  const amount = Number(/<!-- used: ([\d.]+) -->/.exec(body ?? '')?.[1] ?? 0);
  if (m.limit === 0 && Number(m.used.toFixed(2)) > amount) return [100];
  return reachedLevels(m).filter((l) => !told.includes(l));
}

export const meterTitle = (m: Meter): string =>
  `${m.title}: ${share(m)}% of ${m.key === 'total' ? 'the budget' : 'the free space'}`;

export function meterBody(m: Meter, told: readonly number[] = []): string {
  return [
    `${m.title}: ${m.used.toFixed(2)} of ${m.limit} ${m.unit} (${share(m)}%). Alerts at ${LEVELS.join(', ')}%.`,
    '',
    'What counts and what to do: docs/ops/costs.md.',
    meterMarker(m),
    `<!-- used: ${m.used.toFixed(2)} -->`,
    `<!-- told: ${keptLevels(m, told).join(',')} -->`,
  ].join('\n');
}

export function markdown(r: PaidReport, currency: string): string {
  return [
    '# What the game costs',
    '',
    `Known costs without the agreed ones: ${r.total.toFixed(2)} ${currency} a month.`,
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
