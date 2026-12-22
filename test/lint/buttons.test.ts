// Re-audit r3 u5 M3: a bare <button> outside the client's kit (src/ui) is a lint error, except in the files that
// predate the rule (packages/client/bare-buttons.json).
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { expect, it } from 'vitest';

const eslint = new ESLint({ cwd: fileURLToPath(new URL('../..', import.meta.url)) });

async function ruleIds(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: file });
  if (!result) throw new Error(`no lint result for ${file}`);
  return result.messages.map((m) => m.ruleId ?? `fatal: ${m.message}`);
}

const BUTTON = 'export const B = () => <button type="button">x</button>;\n';

it('a screen may not use a bare <button>', async () => {
  expect(await ruleIds('packages/client/src/screens/Fixture.tsx', BUTTON)).toEqual([
    'no-restricted-syntax',
  ]);
});

it('the kit may', async () => {
  expect(await ruleIds('packages/client/src/ui/Fixture.tsx', BUTTON)).toEqual([]);
});

it('a listed file may, until it moves to the kit', async () => {
  expect(await ruleIds('packages/client/src/screens/Friends.tsx', BUTTON)).toEqual([]);
});
