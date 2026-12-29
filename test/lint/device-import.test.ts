// З980: the client's one door to the table is src/device/deviceLink.ts, loaded only when a match on the device starts.
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { expect, it } from 'vitest';

const eslint = new ESLint({ cwd: fileURLToPath(new URL('../..', import.meta.url)) });
const ruleIds = async (file: string, from: string): Promise<(string | null)[]> => {
  const [result] = await eslint.lintText(`export { x } from '${from}';\n`, { filePath: file });
  return (result?.messages ?? []).map((m) => m.ruleId);
};

it.each([
  ['device/deviceLink.ts', '@rollisle/table/device', []],
  ['device/deviceLink.ts', '@rollisle/table/device-rng', []],
  ['device/deviceLink.ts', '@rollisle/table/match', ['no-restricted-imports']],
  ['device/deviceLink.ts', '@rollisle/bots', ['no-restricted-imports']],
  ['device/deviceMatch.ts', '@rollisle/table/device', ['no-restricted-imports']],
  ['app/App.tsx', '@rollisle/table/device', ['no-restricted-imports']],
])('%s importing %s: %j', async (file, from, rules) => {
  expect(await ruleIds(`packages/client/src/${file}`, from)).toEqual(rules);
});
