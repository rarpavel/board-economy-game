// З980: packages/table runs on the server and in the browser: no Node, no server, no Math.random.
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { expect, it } from 'vitest';

const eslint = new ESLint({ cwd: fileURLToPath(new URL('../..', import.meta.url)) });
const ruleIds = async (pkg: string, code: string): Promise<(string | null)[]> => {
  const [result] = await eslint.lintText(code, { filePath: `packages/${pkg}/src/fixture.ts` });
  return (result?.messages ?? []).map((m) => m.ruleId);
};

it.each([
  ['table', '@rollisle/engine', []],
  ['table', '@rollisle/bots', []],
  ['table', './match.ts', []],
  ['table', '@rollisle/server', ['no-restricted-imports']],
  ['table', 'node:crypto', ['no-restricted-imports']],
  ['table', 'crypto', ['no-restricted-imports']],
  ['server', '@rollisle/table/match', []],
  ['bots', '@rollisle/table/match', ['no-restricted-imports']],
  ['client', '@rollisle/table/match', ['no-restricted-imports']],
])('%s importing %s: %j', async (pkg, from, rules) => {
  expect(await ruleIds(pkg, `export { x } from '${from}';\n`)).toEqual(rules);
});

it.each([
  ['export const x = Buffer.from([]);\n', 'no-restricted-globals'],
  ['export const x = Math.random();\n', 'no-restricted-properties'],
])('table: %s', async (code, rule) => {
  expect(await ruleIds('table', code)).toEqual([rule]);
});
