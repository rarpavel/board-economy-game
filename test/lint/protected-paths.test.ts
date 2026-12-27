// The paths that need the human's consent to change (agent hook and the «Protected changes» CI gate), and how a PR's
// file list maps to the changes that need it. The human's decision 27.12: committed tests, snapshots, golden replays and
// migrations do not change in a merged PR without his approval.
import { describe, expect, it } from 'vitest';
import { isProtected } from '../../.claude/hooks/protected-paths.mjs';
import { protectedChanges } from '../../scripts/protected-changes.mjs';

describe('protected paths', () => {
  it.each([
    'packages/server/src/match-room.test.ts',
    'packages/client/src/app/App.slots.test.tsx',
    'packages/client/e2e/auction.e2e.ts',
    'packages/client/e2e-scripted/auction.e2e.ts',
    'packages/client/e2e-bench/scene.e2e.ts',
    'packages/client/e2e-scripted/desktop-baselines.e2e.ts-snapshots/auction-1024x640-scripted-linux.png',
    'packages/client/e2e/ui-kit.e2e.ts-snapshots/kit-chromium-linux.png',
    'packages/engine/src/__snapshots__/reduce.test.ts.snap',
    'golden/replay-001.json',
    'packages/server/migrations/0034_view.sql',
    'test/wire/v8.json',
    'tools/reference-engine/engine.py',
    'packages/server/src/rng.test-util.ts',
  ])('%s is protected', (path) => {
    expect(isProtected(path)).toBe(true);
  });

  it.each([
    'packages/client/src/app/App.tsx',
    'packages/server/src/match-room.ts',
    'packages/client/playwright.config.ts',
    'docs/product/spec.md',
    'packages/server/migrations/meta/_journal.json',
  ])('%s is not', (path) => {
    expect(isProtected(path)).toBe(false);
  });
});

describe('protected changes of a PR', () => {
  it('lists modified, removed and renamed-away protected files and any change to the gate (even a new workflow); new tests pass', () => {
    expect(
      protectedChanges([
        { filename: 'packages/client/src/new.test.ts', status: 'added' },
        { filename: 'packages/server/src/match-room.test.ts', status: 'modified' },
        { filename: 'golden/replay-001.json', status: 'removed' },
        {
          filename: 'packages/client/src/moved.ts',
          status: 'renamed',
          previous_filename: 'packages/client/src/old.test.ts',
        },
        { filename: 'packages/client/src/App.tsx', status: 'modified' },
        { filename: '.claude/hooks/protected-paths.mjs', status: 'modified' },
        { filename: '.github/workflows/auto-merge.yml', status: 'modified' },
        { filename: '.github/workflows/ci.yml', status: 'added' },
        { filename: 'scripts/protected-gate.sh', status: 'modified' },
        { filename: 'packages/client/playwright.config.ts', status: 'modified' },
        { filename: 'packages/server/migrations/meta/_journal.json', status: 'modified' },
      ]),
    ).toEqual([
      'modified packages/server/src/match-room.test.ts',
      'removed golden/replay-001.json',
      'renamed packages/client/src/old.test.ts -> packages/client/src/moved.ts',
      'modified .claude/hooks/protected-paths.mjs (the gate)',
      'modified .github/workflows/auto-merge.yml (the gate)',
      'added .github/workflows/ci.yml (the gate)',
      'modified scripts/protected-gate.sh (the gate)',
      'modified packages/client/playwright.config.ts (the gate)',
    ]);
  });
});
