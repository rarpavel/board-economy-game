// Proves that the AGENTS.md MUST rules encoded in eslint.config.js fire (issue #3).
// Each case lints a fixture as if it lived at `file`; nothing is written to disk.
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint({ cwd: fileURLToPath(new URL('../..', import.meta.url)) });

async function ruleIds(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: file });
  if (!result) throw new Error(`no lint result for ${file}`);
  return result.messages.map((m) => m.ruleId ?? `fatal: ${m.message}`);
}

const PACKAGES = ['engine', 'protocol', 'bots', 'server', 'client', 'skins'] as const;
const ENGINE = 'packages/engine/src/fixture.ts';

describe('Math.random is banned in every package', () => {
  it.each(PACKAGES)('%s', async (pkg) => {
    expect(
      await ruleIds(`packages/${pkg}/src/fixture.ts`, 'export const r = Math.random();\n'),
    ).toEqual(['no-restricted-properties']);
  });
});

describe('engine has no clock, timers or I/O globals', () => {
  it.each([
    ['Date', 'export const t = Date.now();\n'],
    ['new Date', 'export const t = new Date();\n'],
    ['setTimeout', 'setTimeout(() => undefined, 1);\n'],
    ['setInterval', 'setInterval(() => undefined, 1);\n'],
    ['performance', 'export const t = performance.now();\n'],
    ['fetch', "export const p = fetch('https://example.com');\n"],
  ])('%s', async (_name, code) => {
    expect(await ruleIds(ENGINE, code)).toEqual(['no-restricted-globals']);
  });
});

describe('engine imports no Node built-ins, external modules or other packages', () => {
  it.each([
    ['node: built-in', "import fs from 'node:fs';\nexport const a = fs;\n"],
    ['bare built-in', "import fs from 'fs';\nexport const a = fs;\n"],
    ['npm module', "import { z } from 'zod';\nexport const a = z;\n"],
    [
      'workspace package',
      "import { PACKAGE_NAME } from '@rollisle/protocol';\nexport const a = PACKAGE_NAME;\n",
    ],
    [
      'relative path into a package',
      "import { PACKAGE_NAME } from '../../protocol/src/index.ts';\nexport const a = PACKAGE_NAME;\n",
    ],
  ])('%s', async (_name, code) => {
    const ids = await ruleIds(ENGINE, code);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids)).toEqual(new Set(['no-restricted-imports']));
  });
});

describe('import direction follows docs/architecture.md', () => {
  const imp = (pkg: string): string =>
    `import { PACKAGE_NAME } from '@rollisle/${pkg}';\nexport const a = PACKAGE_NAME;\n`;

  it.each([
    ['skins', 'engine'],
    ['protocol', 'bots'],
    ['protocol', 'server'],
    ['bots', 'server'],
    ['bots', 'client'],
    ['client', 'server'],
    ['client', 'bots'],
  ])('%s must not import %s', async (from, to) => {
    expect(await ruleIds(`packages/${from}/src/fixture.ts`, imp(to))).toEqual([
      'no-restricted-imports',
    ]);
  });

  it.each([
    ['protocol', 'engine'],
    ['bots', 'protocol'],
    ['server', 'bots'],
    ['server', 'skins'],
    ['client', 'protocol'],
    ['client', 'skins'],
  ])('%s may import %s', async (from, to) => {
    expect(await ruleIds(`packages/${from}/src/fixture.ts`, imp(to))).toEqual([]);
  });

  it('engine may import its own modules', async () => {
    expect(await ruleIds(ENGINE, "export { PACKAGE_NAME } from './index.ts';\n")).toEqual([]);
  });
});
