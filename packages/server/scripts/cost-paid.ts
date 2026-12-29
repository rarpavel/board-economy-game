/**
 * Daily check of what the game really costs (З891, docs/ops/costs.md).
 *
 *   GH_TOKEN=… REPO=owner/name pnpm --filter @rollisle/server cost-paid --backup-bytes N [--out FILE]
 *
 * One issue per meter (label ops:alert): a comment for each new level of 50/80/100%. DRY_RUN=1 prints the issues
 * instead. COSTS_FILE overrides ops/costs.json. DRILL=1 (with the fixture costs) writes the issues as «Drill: …» and
 * closes them: a test that the alert reaches a person. Exit 2 when something could not be read or written.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  keptLevels,
  markdown,
  meterBody,
  meterMarker,
  meterTitle,
  newLevels,
  paidReport,
  parseCosts,
  reachedLevels,
  toldLevels,
  type Meter,
} from '../src/ops/paid.ts';

const { values } = parseArgs({
  options: { 'backup-bytes': { type: 'string' }, out: { type: 'string' } },
});
const dryRun = process.env['DRY_RUN'] === '1';
const drill = process.env['DRILL'] === '1';

interface Issue {
  readonly number: number;
  readonly state: string;
  readonly body: string | null;
}

async function github(path: string, method = 'GET', body?: unknown): Promise<unknown> {
  const res = await fetch(`https://api.github.com/repos/${process.env['REPO'] ?? ''}/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${process.env['GH_TOKEN'] ?? ''}`,
      accept: 'application/vnd.github+json',
      'content-type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!res.ok) throw new Error(`GitHub ${path}: HTTP ${res.status}`);
  return res.json();
}

async function tell(m: Meter): Promise<void> {
  const levels = reachedLevels(m);
  const title = drill ? `Drill: ${meterTitle(m)}` : meterTitle(m);
  if (dryRun) {
    if (levels.length > 0) console.log(`DRY_RUN: issue «${title}»\n${meterBody(m)}`);
    return;
  }
  if (drill) {
    if (levels.length === 0) return;
    // Without the marker: the daily run must not take the drill for the real issue.
    const body =
      'A test of the cost alerts with invented numbers (docs/ops/costs.md). Nothing to do.';
    const { number } = (await github('issues', 'POST', {
      title,
      body,
      labels: ['ops:alert'],
    })) as Issue;
    for (const l of levels)
      await github(`issues/${number}/comments`, 'POST', { body: `Drill: ${l}% reached.` });
    await github(`issues/${number}`, 'PATCH', { state: 'closed' });
    console.log(`drill: issue #${number}, levels ${levels.join(', ')}`);
    return;
  }
  const list = (await github(
    'issues?labels=ops:alert&state=all&sort=updated&per_page=100',
  )) as Issue[];
  // Every run edits the issue, so it stays among the latest.
  const issue = list.find((i) => (i.body ?? '').includes(meterMarker(m)));
  if (issue === undefined) {
    if (levels.length > 0)
      await github('issues', 'POST', { title, body: meterBody(m), labels: ['ops:alert'] });
    return;
  }
  const told = toldLevels(issue.body);
  const news = newLevels(m, issue.body);
  // The comment is what sends the mail, so it goes first: a failure after it repeats a level instead of losing it.
  if (news.length > 0)
    await github(`issues/${issue.number}/comments`, 'POST', {
      body: `${news.map((l) => `${l}%`).join(', ')} reached. ${title} (${m.used.toFixed(2)} ${m.unit}).`,
    });
  // Closing the issue silences it until the next level.
  const state =
    news.length > 0
      ? { state: 'open' }
      : keptLevels(m, told).length === 0
        ? { state: 'closed' }
        : {};
  await github(`issues/${issue.number}`, 'PATCH', { title, body: meterBody(m, told), ...state });
}

try {
  const bytes = Number(values['backup-bytes'] || NaN);
  if (!Number.isInteger(bytes) || bytes < 0) throw new Error('--backup-bytes must be a size');
  const file = process.env['COSTS_FILE'] || new URL('../../../ops/costs.json', import.meta.url);
  const costs = parseCosts(JSON.parse(readFileSync(file, 'utf8')));
  const report = paidReport(costs, bytes);
  const md = markdown(report, costs.currency);
  console.log(md);
  if (values.out !== undefined) writeFileSync(values.out, md);
  for (const x of report.missing) console.log(`::warning::cost check: ${x} (docs/ops/costs.md)`);
  for (const m of report.meters) await tell(m);
} catch (e) {
  console.error(`cost-paid: ${(e as Error).message}`);
  process.exit(2);
}
