/**
 * Static caps on fly.toml (#73 decision 2, CI job `check`): fails when fly.toml asks for more machines, a bigger VM,
 * more memory or more regions than ops/budget.json allows. Fly has no spend limit, so this is the first brake.
 *
 *   pnpm --filter @rollisle/server cost:fly-config [fly.toml] [budget.json]
 */
import { readFileSync } from 'node:fs';
import { checkFlyConfig, parseBudget, parseFlyToml } from '../src/ops/cost.ts';

const root = new URL('../../../', import.meta.url);
const [tomlPath, budgetPath] = process.argv.slice(2);
const toml = readFileSync(tomlPath ?? new URL('fly.toml', root), 'utf8');
const budget = parseBudget(
  JSON.parse(readFileSync(budgetPath ?? new URL('ops/budget.json', root), 'utf8')),
);
const problems = checkFlyConfig(parseFlyToml(toml), budget);
if (problems.length > 0) {
  for (const p of problems)
    console.error(`::error file=fly.toml::${p} (ops/budget.json, docs/ops/costs.md)`);
  process.exit(1);
}
console.log('fly.toml is within ops/budget.json caps');
