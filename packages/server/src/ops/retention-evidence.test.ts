import { describe, expect, it } from 'vitest';
import { retentionEvidence as evidence, type RetentionRow } from './retention-evidence.ts';

const retentionEvidence = (rows: readonly RetentionRow[], taken: Date | null) =>
  evidence(rows, taken, ['journal']);
const at = (iso: string): Date => new Date(iso);
const RUN = at('2026-12-28T04:00:00Z');
const rows = (last: Date | null, failures = 0): RetentionRow[] => [
  { name: 'journal', failures, lastRunAt: last },
  { name: 'runner', failures: 0, lastRunAt: last },
];

describe('retention evidence of a backup (release checklist row 10)', () => {
  it('names the last run, its age at the dump and that no rule failed', () => {
    const e = retentionEvidence(rows(RUN), at('2026-12-28T14:30:00Z'));
    expect(e.line).toBe(
      'retention: last run 2026-12-28T04:00:00.000Z, 10.5 h before the dump; 1 of 1 rules ran, failed: none',
    );
    expect(e.warnings).toEqual([]);
  });

  it('warns about a failing rule, an old run and a runner that never ran', () => {
    expect(retentionEvidence(rows(RUN, 2), RUN).warnings).toEqual([
      'retention rules failed: journal (2 in a row)',
    ]);
    // Due after 23 h, started within the next hour, half an hour of slack: 24.5 h is the edge.
    expect(retentionEvidence(rows(RUN), at('2026-12-29T04:30:00Z')).warnings).toEqual([]);
    expect(retentionEvidence(rows(RUN), at('2026-12-29T04:31:00Z')).warnings).toHaveLength(1);
    expect(retentionEvidence(rows(null), RUN).warnings).toHaveLength(1);
    expect(retentionEvidence([], RUN).warnings).toHaveLength(1);
  });

  it('does not judge the age when the time of the dump is unknown', () => {
    const e = retentionEvidence(rows(RUN), null);
    expect(e.line).toContain('last run 2026-12-28T04:00:00.000Z;');
    expect(e.warnings).toEqual([]);
  });

  it('names a rule that the time budget keeps skipping and ignores a rule that is gone', () => {
    const old = { name: 'journal', failures: 0, lastRunAt: at('2026-12-20T04:00:00Z') };
    const gone = { name: 'removedRule', failures: 5, lastRunAt: at('2026-12-01T04:00:00Z') };
    const runner = { name: 'runner', failures: 0, lastRunAt: RUN };
    const e = retentionEvidence([old, gone, runner], RUN);
    expect(e.warnings).toEqual(['retention rules without a run in two days: journal']);
    expect(e.line).toContain('failed: none');
    expect(evidence([runner], RUN, ['journal']).warnings).toHaveLength(1);
  });
});
