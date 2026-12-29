// З970: the client's one door to the bots is @rollisle/bots/advice, and only from src/advice (loaded on a tap).
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { expect, it } from 'vitest';

const eslint = new ESLint({ cwd: fileURLToPath(new URL('../..', import.meta.url)) });
const ruleIds = async (file: string, from: string): Promise<(string | null)[]> => {
  const [result] = await eslint.lintText(`export { x } from '${from}';\n`, { filePath: file });
  return (result?.messages ?? []).map((m) => m.ruleId);
};

it.each([
  ['advice/fixture.ts', '@rollisle/bots/advice', []],
  ['advice/fixture.ts', '@rollisle/bots', ['no-restricted-imports']],
  ['advice/fixture.ts', '@rollisle/server', ['no-restricted-imports']],
  ['match/fixture.ts', '@rollisle/bots/advice', ['no-restricted-imports']],
])('%s importing %s: %j', async (file, from, rules) => {
  expect(await ruleIds(`packages/client/src/${file}`, from)).toEqual(rules);
});
