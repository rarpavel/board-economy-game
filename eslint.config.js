// @ts-check
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import bareButtons from './packages/client/bare-buttons.json' with { type: 'json' };

/**
 * Allowed workspace imports per package (docs/architecture.md, AGENTS.md Layout).
 * engine ← protocol ← {bots, server, client}; bots ← table ← server; skins ← {server, client}.
 * @type {Record<string, string[]>}
 */
const ALLOWED_IMPORTS = {
  engine: [],
  skins: [],
  protocol: ['engine'],
  bots: ['engine', 'protocol'],
  table: ['engine', 'protocol', 'bots'],
  server: ['engine', 'protocol', 'bots', 'table', 'skins'],
  client: ['engine', 'protocol', 'skins'],
};
const PACKAGES = Object.keys(ALLOWED_IMPORTS);

/** ADR 0004: GSAP stays inside the client motion module; other code calls the motion queue (#88). */
const GSAP_ONLY_IN_MOTION = {
  regex: '^gsap(/|$)',
  message:
    'Only packages/client/src/motion/ imports gsap (ADR 0004); use the motion module instead.',
};

/** @param {string} pkg @param {string[]} [more] */
function importRestrictions(pkg, more = []) {
  const allowed = [...(ALLOWED_IMPORTS[pkg] ?? []), ...more];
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
      '**/dist-app/**',
      'apps/ios/xcode/**',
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
    // З970: the advice after a match asks the expert bot; the one file loaded on a tap takes it, so it never joins the first load.
    files: ['packages/client/src/advice/AdviceList.tsx', 'packages/client/src/advice/*.test.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...importRestrictions('client', ['bots']),
            GSAP_ONLY_IN_MOTION,
            { regex: '^@rollisle/bots$', message: 'The client takes only @rollisle/bots/advice.' },
          ],
        },
      ],
    },
  },
  {
    // З980: a match on the device runs the room's own table; only the file loaded when one starts takes it.
    files: ['packages/client/src/device/deviceLink.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...importRestrictions('client', ['table']),
            GSAP_ONLY_IN_MOTION,
            {
              regex: '^@rollisle/table/(?!device(-rng)?$)',
              message: 'The client takes only @rollisle/table/device and device-rng.',
            },
          ],
        },
      ],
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
    // З980: the table runs on the server and in the browser, so nothing of Node in it.
    files: ['packages/table/src/**/*.ts'],
    ignores: ['packages/table/src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...importRestrictions('table'),
            {
              regex: '^(?!\\.{1,2}/)(?!@rollisle/)',
              message:
                'packages/table also runs in the browser: only its own files and @rollisle/* (З980).',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        ...['Buffer', 'process', 'setImmediate'].map((name) => ({
          name,
          message: `packages/table also runs in the browser, which has no ${name} (З980).`,
        })),
      ],
    },
  },
  {
    files: ['packages/client/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // Tech-lead audit r1 M6: hooks in a fixed order, and every value an effect reads in its dependencies (network
    // audit r1 H1 was a missing dependency). Only the two core rules, not the React Compiler set.
    files: ['packages/client/src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    // Re-audit r3 u5 M3: screens take their buttons from the kit (src/ui: Button, ContextButton …), not a
    // bare <button>. packages/client/bare-buttons.json lists the files that predate the rule with their count; it only
    // shrinks (src/ui/bareButtons.test.ts fails when a count moves either way).
    files: ['packages/client/src/**/*.tsx'],
    ignores: [
      'packages/client/src/ui/**',
      'packages/client/src/**/*.test.tsx',
      ...Object.keys(bareButtons).map((f) => `packages/client/${f}`),
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXOpeningElement[name.name='button']",
          message:
            'Use a kit button from src/ui (Button, ContextButton) instead of a bare <button> (re-audit r3 u5 M3).',
        },
      ],
    },
  },
  {
    // Build-time scripts of the client run in Node (#79 budget).
    files: ['packages/client/scripts/**/*.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['packages/server/**/*.ts', '*.js', '*.ts', 'scripts/**/*.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // The app shells (ADR 0010): Electron's main process, build and test scripts.
    files: ['apps/**/*.{mjs,cjs}'],
    languageOptions: { globals: { ...globals.node } },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    // Runs inside the page on Android.
    files: ['apps/mobile/android/app/src/main/assets/shell.js'],
    languageOptions: { globals: { ...globals.browser } },
  },
);
