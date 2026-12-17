/**
 * Cost check (#73, D80). `--mode daily`: reads this month's Fly bill, judges it against ops/budget.json, opens or
 * updates the monthly «Hosting budget» issue (label ops:alert) at 50/80/100/150% and scales down at 150%.
 * `--mode hourly`: destroys stopped machines of an old image (left by #72 drains). Exit 2 when something could not
 * be read: the workflow then opens «Cost check broken» instead of going quiet.
 *
 *   FLY_ORG=… FLY_APP=… FLY_API_TOKEN=<org token> GH_TOKEN=… REPO=owner/name \
 *     pnpm --filter @rollisle/server cost-check --mode daily|hourly
 *
 * DRY_RUN=1 prints every write (flyctl destroy/scale/alert, the issue) instead of doing it. FIXTURE=<dir> reads
 * billing-usage.json and machines.json from that directory instead of calling flyctl. BUDGET_FILE overrides
 * ops/budget.json (the CI dry run uses ops/fixtures/budget.json so the 150% path runs).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  announcedFrom,
  issueBody,
  issueTitle,
  judgeBill,
  machinesToDestroy,
  monthMarker,
  parseBudget,
  parseMachines,
  usageCents,
  type BillVerdict,
  type Machine,
} from '../src/ops/cost.ts';

const { values } = parseArgs({ options: { mode: { type: 'string', default: 'daily' } } });
const mode = values.mode;
if (mode !== 'daily' && mode !== 'hourly') {
  console.error('--mode must be daily or hourly');
  process.exit(2);
}

const env = (k: string): string | null => {
  const v = process.env[k]?.trim();
  return v === undefined || v === '' ? null : v;
};
const dryRun = env('DRY_RUN') === '1';
const fixture = env('FIXTURE');
const root = new URL('../../../', import.meta.url);

function need(k: string): string {
  const v = env(k);
  if (v === null) throw new Error(`${k} is not set (docs/ops/costs.md)`);
  return v;
}

const app = (): string => env('FLY_APP') ?? 'rollisle-server';

/** A read: from the fixture directory when FIXTURE is set, else flyctl. */
function readJson(fixtureName: string, args: readonly string[]): unknown {
  if (fixture !== null) return JSON.parse(readFileSync(`${fixture}/${fixtureName}`, 'utf8'));
  return JSON.parse(
    execFileSync('flyctl', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }),
  );
}

/** A write: printed under DRY_RUN. */
function fly(args: readonly string[]): void {
  if (dryRun) {
    console.log(`DRY_RUN: flyctl ${args.join(' ')}`);
    return;
  }
  execFileSync('flyctl', args, { stdio: 'inherit' });
}

function destroy(list: readonly Machine[]): void {
  if (list.length === 0) console.log('no machines to destroy');
  for (const m of list) {
    console.log(`destroying ${m.id} (${m.state}, build ${m.build ?? '?'})`);
    fly(['machine', 'destroy', m.id, '--app', app(), '--force']);
  }
}

function machines(): Machine[] {
  return parseMachines(readJson('machines.json', ['machines', 'list', '--app', app(), '--json']));
}

interface Issue {
  readonly number: number;
  readonly body: string | null;
}

async function github(path: string, init?: { method: string; body: unknown }): Promise<unknown> {
  const res = await fetch(`https://api.github.com/repos/${need('REPO')}/${path}`, {
    method: init?.method ?? 'GET',
    headers: {
      authorization: `Bearer ${need('GH_TOKEN')}`,
      accept: 'application/vnd.github+json',
      'content-type': 'application/json',
    },
    ...(init === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  if (!res.ok) throw new Error(`GitHub ${path}: HTTP ${res.status}`);
  return res.json();
}

const githubWrites = (): boolean => !dryRun && env('GH_TOKEN') !== null;

async function monthIssue(month: string): Promise<Issue | null> {
  if (!githubWrites()) return null;
  const list = (await github('issues?labels=ops:alert&state=all&per_page=100')) as Issue[];
  return list.find((i) => (i.body ?? '').includes(monthMarker(month))) ?? null;
}

async function daily(): Promise<void> {
  const budget = parseBudget(
    JSON.parse(readFileSync(env('BUDGET_FILE') ?? new URL('ops/budget.json', root), 'utf8')),
  );
  const org = fixture === null ? need('FLY_ORG') : (env('FLY_ORG') ?? 'fixture');
  const cents = usageCents(
    readJson('billing-usage.json', ['billing', 'usage', '--json', '-o', org]),
  );
  const month = new Date().toISOString().slice(0, 7);
  const limit = budget.monthly.fly;
  console.log(`Fly usage in ${month}: ${(cents / 100).toFixed(2)} ${budget.currency}`);
  if (limit === null) {
    console.log('ops/budget.json has no Fly budget yet (#71): usage reported only');
    return;
  }
  // Fly's own backstop email at 90%/100% (does not stop spending). Idempotent, so every daily run sets it.
  fly(['billing', 'alert', 'set', String(limit), '-o', org]);

  const issue = await monthIssue(month);
  const announced = announcedFrom(issue?.body ?? null);
  const v = judgeBill(cents, limit, announced);
  console.log(
    `share ${((v.shareBp ?? 0) / 100).toFixed(1)}%, reached ${v.reached.join(',') || 'none'}`,
  );

  if (v.reached.length === 0) return;
  // The issue first: a failed destroy must not swallow the 150% alert.
  await writeIssue(month, cents, v, limit, budget.currency, issue, announced);
  if (v.scaleDown) {
    destroy(machinesToDestroy(machines(), 'scaleDown'));
    fly(['scale', 'count', '1', '--app', app(), '--yes']);
  }
}

async function writeIssue(
  month: string,
  cents: number,
  v: BillVerdict,
  limit: number,
  currency: string,
  issue: Issue | null,
  announced: readonly number[],
): Promise<void> {
  const title = issueTitle(month, v);
  const body = issueBody(month, cents, v, limit, currency, announced);
  if (!githubWrites()) {
    console.log(`DRY_RUN: issue «${title}» (label ops:alert)\n${body}`);
    return;
  }
  if (issue === null) {
    await github('issues', { method: 'POST', body: { title, body, labels: ['ops:alert'] } });
  } else {
    // Reopened only by a new threshold: closing the issue silences the daily updates until the next one.
    const reopen = v.announce.length > 0 ? { state: 'open' } : {};
    await github(`issues/${issue.number}`, { method: 'PATCH', body: { title, body, ...reopen } });
    // A body edit notifies nobody; a new threshold is a comment so Pasha gets the GitHub notification.
    if (v.announce.length > 0)
      await github(`issues/${issue.number}/comments`, {
        method: 'POST',
        body: {
          body: `${v.announce.map((t) => `${t}%`).join(', ')} of the monthly Fly budget reached.`,
        },
      });
  }
}

try {
  if (mode === 'daily') await daily();
  else destroy(machinesToDestroy(machines(), 'hourly'));
} catch (e) {
  console.error(`cost-check: ${(e as Error).message}`);
  process.exit(2);
}
