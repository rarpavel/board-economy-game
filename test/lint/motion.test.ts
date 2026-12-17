// ADR 0004 / #88: GSAP is imported only inside the client motion module.
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint({ cwd: fileURLToPath(new URL('../..', import.meta.url)) });

async function ruleIds(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: file });
  if (!result) throw new Error(`no lint result for ${file}`);
  return result.messages.map((m) => m.ruleId ?? `fatal: ${m.message}`);
}

const GSAP = "import { gsap } from 'gsap';\nexport const g = gsap;\n";

describe('gsap only inside packages/client/src/motion', () => {
  it.each([
    'packages/client/src/board/fixture.ts',
    'packages/client/src/match/Fixture.tsx',
    'packages/client/src/screens/fixture.ts',
    'packages/server/src/fixture.ts',
    'packages/skins/src/fixture.ts',
  ])('%s may not import gsap', async (file) => {
    expect(await ruleIds(file, GSAP)).toEqual(['no-restricted-imports']);
  });

  it('a subpath import is caught too', async () => {
    expect(
      await ruleIds(
        'packages/client/src/board/fixture.ts',
        "import { gsap } from 'gsap/all';\nexport const g = gsap;\n",
      ),
    ).toEqual(['no-restricted-imports']);
  });

  it('the motion module may', async () => {
    expect(await ruleIds('packages/client/src/motion/fixture.ts', GSAP)).toEqual([]);
  });

  it('the motion module still follows the import direction', async () => {
    expect(
      await ruleIds(
        'packages/client/src/motion/fixture.ts',
        "import { PACKAGE_NAME } from '@rollisle/server';\nexport const a = PACKAGE_NAME;\n",
      ),
    ).toEqual(['no-restricted-imports']);
  });
});
