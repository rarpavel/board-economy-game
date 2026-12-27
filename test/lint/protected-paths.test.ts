// The paths that need the human's consent to change (agent hook and the «Protected changes» CI gate), how a PR's file
// list maps to the changes that need it, and how its description's consent lines cover them. The human's decision
// 27.12: committed tests, snapshots and golden replays do not change in a merged PR without his consent.
import { describe, expect, it } from 'vitest';
import { isProtected, needsConsent } from '../../.claude/hooks/protected-paths.mjs';
import { consentedFiles, protectedChanges } from '../../scripts/protected-changes.mjs';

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
    'test/wire/v8.json',
  ])('%s needs consent in CI and is blocked by the hook', (path) => {
    expect(needsConsent(path)).toBe(true);
    expect(isProtected(path)).toBe(true);
  });

  it.each(['packages/server/migrations/0034_view.sql', 'tools/reference-engine/engine.py'])(
    '%s is blocked by the hook only',
    (path) => {
      expect(isProtected(path)).toBe(true);
      expect(needsConsent(path)).toBe(false);
    },
  );

  it.each([
    'packages/client/src/app/App.tsx',
    'packages/server/src/match-room.ts',
    'packages/client/playwright.config.ts',
    '.github/workflows/ci.yml',
    'docs/product/spec.md',
  ])('%s is not protected', (path) => {
    expect(isProtected(path)).toBe(false);
  });
});

describe('protected changes of a PR', () => {
  it('lists modified, removed and renamed-away committed tests, snapshots and goldens; new ones pass', () => {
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
        { filename: 'packages/server/migrations/0034_view.sql', status: 'modified' },
        { filename: '.github/workflows/ci.yml', status: 'modified' },
        { filename: 'test/moved-in.ts', status: 'renamed', previous_filename: 'src/moved-in.ts' },
        { filename: 'golden/same.json', status: 'unchanged' },
      ]),
    ).toEqual([
      {
        file: 'packages/server/src/match-room.test.ts',
        change: 'modified packages/server/src/match-room.test.ts',
      },
      { file: 'golden/replay-001.json', change: 'removed golden/replay-001.json' },
      {
        file: 'packages/client/src/old.test.ts',
        change: 'renamed packages/client/src/old.test.ts -> packages/client/src/moved.ts',
      },
    ]);
  });
});

describe('consent lines', () => {
  it('maps each named file to its decision id; other text and malformed lines count for nothing', () => {
    const body = [
      '## What changed',
      'protected-consent: a.test.ts (no id)',
      'protected-consent: cmsg_01ABC a.test.ts, `b.png`',
      '  protected-consent:   cmsg_02XYZ   c/d.json\r',
      '- protected-consent: cmsg_04a-b_c e.png',
      'Mentions protected-consent: cmsg_03 e.test.ts in prose',
    ].join('\n');
    expect([...consentedFiles(body)]).toEqual([
      ['a.test.ts', 'cmsg_01ABC'],
      ['b.png', 'cmsg_01ABC'],
      ['c/d.json', 'cmsg_02XYZ'],
      ['e.png', 'cmsg_04a-b_c'],
    ]);
    expect(consentedFiles(null).size).toBe(0);
  });
});
