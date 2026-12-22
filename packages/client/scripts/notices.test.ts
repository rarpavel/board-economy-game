/**
 * Legal audit 22.12 (zone 3 B4-1): the build lists every bundled package once, with its licence, and leaves our own
 * workspace packages out.
 */
import { describe, expect, it } from 'vitest';
import { bundledPackages, noticesText, packageRoot } from './notices.ts';

const NM = '/repo/node_modules/.pnpm/x@1/node_modules';

describe('third-party notices', () => {
  it('finds the package directory of a bundled module, scoped or not', () => {
    expect(packageRoot(`${NM}/react/cjs/react.production.js`)).toBe(`${NM}/react`);
    expect(packageRoot(`${NM}/@colyseus/sdk/build/index.mjs?commonjs-proxy`)).toBe(
      `${NM}/@colyseus/sdk`,
    );
    expect(packageRoot('/repo/packages/client/src/main.tsx')).toBeNull();
    expect(packageRoot('\0vite/preload-helper')).toBeNull();
  });

  it('lists each package once, sorted, without private workspace packages', () => {
    const manifests: Record<string, object> = {
      [`${NM}/react/package.json`]: { name: 'react', version: '19.3.1', license: 'MIT' },
      [`${NM}/@colyseus/sdk/package.json`]: {
        name: '@colyseus/sdk',
        version: '0.18.10',
        license: 'MIT',
      },
      [`${NM}/@rollisle/engine/package.json`]: { name: '@rollisle/engine', private: true },
    };
    const list = bundledPackages(
      [
        `${NM}/react/index.js`,
        `${NM}/react/cjs/react.production.js`,
        `${NM}/@colyseus/sdk/build/index.mjs`,
        `${NM}/@rollisle/engine/src/index.ts`,
      ],
      (p) => JSON.stringify(manifests[p]),
    );
    expect(list.map((p) => `${p.name} ${p.license}`)).toEqual(['@colyseus/sdk MIT', 'react MIT']);
    expect(list.find((p) => p.name === 'react')?.files).toHaveLength(2);
    // No licence file on disk here: the entry still names the licence.
    expect(noticesText(list)).toContain('react 19.3.1\nLicense: MIT\n\nSee the MIT licence.');
  });
});
