// @ts-check
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Allowed workspace imports per package (docs/architecture.md, AGENTS.md Layout).
 * engine ← protocol ← {bots, server, client}; skins ← {server, client}.
 * @type {Record<string, string[]>}
 */
const ALLOWED_IMPORTS = {
  engine: [],
  skins: [],
  protocol: ['engine'],
  bots: ['engine', 'protocol'],
  server: ['engine', 'protocol', 'bots', 'skins'],
  client: ['engine', 'protocol', 'skins'],
};
const PACKAGES = Object.keys(ALLOWED_IMPORTS);

/** ADR 0004: GSAP stays inside the client motion module; other code calls the motion queue (#88). */
const GSAP_ONLY_IN_MOTION = {
  regex: '^gsap(/|$)',
  message:
    'Only packages/client/src/motion/ imports gsap (ADR 0004); use the motion module instead.',
};

/** @param {string} pkg */
function importRestrictions(pkg) {
  const allowed = ALLOWED_IMPORTS[pkg] ?? [];
  const forbidden = PACKAGES.filter((p) => p !== pkg && !allowed.includes(p));
  /** @type {{ regex: string, message: string }[]} */
  const patterns = [
    {
      // Reaching into another package by relative path bypasses its public entry.
      regex: `^(\\.\\./)+(?:packages/)?(${PACKAGES.join('|')})(/|$)`,
      message: 'Import other workspace packages by name (@rollisle/<pkg>), not by relative path.',
    },
  ];
  if (forbidden.length > 0) {
    patterns.push({
      regex: `^@rollisle/(${forbidden.join('|')})(/|$)`,
      message: `@rollisle/${pkg} may import only: ${allowed.length ? allowed.map((p) => '@rollisle/' + p).join(', ') : 'no workspace packages'} (docs/architecture.md).`,
    });
  }
  return patterns;
}

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      'tools/**',
      'docs/**',
      '.claude/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: { ...globals.es2023 } },
    rules: {
      // AGENTS.md MUST: randomness only via crypto.randomInt on the server.
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Math.random is forbidden. Server randomness uses crypto.randomInt (AGENTS.md).',
        },
      ],
    },
  },
  ...PACKAGES.map((pkg) => ({
    files: [`packages/${pkg}/**/*.{ts,tsx}`],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [...importRestrictions(pkg), GSAP_ONLY_IN_MOTION] },
      ],
    },
  })),
  {
    files: ['packages/client/src/motion/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: importRestrictions('client') }],
    },
  },
  {
    // AGENTS.md MUST: engine is pure — no I/O, clock, timers or randomness.
    files: ['packages/engine/**/*.ts'],
    // Test tooling (vitest config, setup files) runs in Node, not in the engine.
    ignores: [
      'packages/engine/**/*.test.ts',
      'packages/engine/**/*.setup.ts',
      'packages/engine/vitest.config.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...importRestrictions('engine'),
            {
              regex: '^(?!\\.{1,2}/)(?!@rollisle/engine(/|$))',
              message: 'engine imports no external modules (no I/O, clock, timers, randomness).',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        ...[
          'Date',
          'setTimeout',
          'setInterval',
          'setImmediate',
          'queueMicrotask',
          'fetch',
          'crypto',
          'performance',
          'process',
          'require',
        ].map((name) => ({
          name,
          message: `engine must not use ${name} (AGENTS.md: no clock, timers, I/O or randomness).`,
        })),
      ],
    },
  },
  {
    files: ['packages/client/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // Build-time scripts of the client run in Node (#79 budget).
    files: ['packages/client/scripts/**/*.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['packages/server/**/*.ts', '*.js', '*.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
);
