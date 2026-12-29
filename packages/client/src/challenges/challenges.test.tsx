// @vitest-environment jsdom
/** Spec §25 З950: progress on the device, the goal's line and the end of a challenge. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ChallengeGoal, type ChallengeRun } from './ChallengeGoal.tsx';
import { ChallengeList } from './ChallengeList.tsx';
import {
  challengeOfMatch,
  CHALLENGES_PASSED_KEY,
  markChallengeMatch,
  markChallengePassed,
  passedChallenges,
} from './progress.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  localStorage.clear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const by = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);

describe('progress', () => {
  it('keeps each passed one once and ignores what it cannot read', () => {
    expect(passedChallenges()).toEqual([]);
    markChallengePassed('build');
    markChallengePassed('group');
    markChallengePassed('build');
    expect(passedChallenges()).toEqual(['group', 'build']);
    localStorage.setItem(CHALLENGES_PASSED_KEY, '["group","gone",4]');
    expect(passedChallenges()).toEqual(['group']);
    localStorage.setItem(CHALLENGES_PASSED_KEY, '{');
    expect(passedChallenges()).toEqual([]);
  });

  it('remembers which match is a challenge, for each tab and for a new one', () => {
    markChallengeMatch('m1', 'duel');
    expect(challengeOfMatch('m1')).toBe('duel');
    expect(challengeOfMatch('m2')).toBeNull();
    // Another tab starts its own; this one keeps the first.
    localStorage.setItem('rl.challengeMatch', '{"matchId":"m2","id":"debt"}');
    expect(challengeOfMatch('m1')).toBe('duel');
    sessionStorage.clear();
    expect(challengeOfMatch('m2')).toBe('debt');
  });
});

it('the list marks the passed ones and starts the one pressed', () => {
  const start = vi.fn();
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ChallengeList passed={['group']} busy={false} onStart={start} />
      </I18nProvider>,
    ),
  );
  expect(document.querySelectorAll('[data-testid="challenge-done"]')).toHaveLength(1);
  act(() => by('challenge-debt')?.querySelector('button')?.click());
  expect(start).toHaveBeenCalledExactlyOnceWith('debt');
});

describe('goal of the match', () => {
  const config = {
    board: [{ kind: 'start' }, { kind: 'property', group: 'A' }, { kind: 'property', group: 'A' }],
    groups: { A: { price: 100, levelPrice: 100 } },
    infra: { price: 200 },
    jailFine: 50,
    redeemFeeBp: 1000,
    upgradeSaleBp: 5000,
  } as unknown as Config;
  const at = (over: { round?: number; owned?: number; out?: boolean }): State =>
    ({
      status: 'playing',
      round: over.round ?? 1,
      interrupts: [],
      seats: [
        { seat: 0, cash: 300, jailPasses: 0, status: over.out === true ? 'bankrupt' : 'active' },
        { seat: 1, cash: 500, jailPasses: 0, status: 'active' },
      ],
      cells: [0, 1, 2].map((index) => ({
        index,
        owner: index > 0 && index <= (over.owned ?? 1) ? 0 : null,
        level: 0,
        mortgage: null,
      })),
    }) as unknown as State;
  const run = (): ChallengeRun & { onEnd: ReturnType<typeof vi.fn<() => void>> } => ({
    id: 'group',
    onEnd: vi.fn<() => void>(),
    onStart: vi.fn(),
    onList: vi.fn(),
  });
  const show = (r: ChallengeRun, state: State, settled = true): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <ChallengeGoal
            run={r}
            state={state}
            config={config}
            me={0}
            settled={settled}
            onLeave={() => undefined}
          />
        </I18nProvider>,
      ),
    );

  it('shows how far it is, and ends once when it is reached and the board has settled', () => {
    const r = run();
    show(r, at({}));
    expect(by('challenge-goal')?.textContent).toContain('Група: 1 з 2');
    expect(by('challenge-goal')?.textContent).toContain('Раунд 1 з 8');
    show(r, at({ owned: 2 }), false);
    expect(by('challenge-end')).toBeNull();
    show(r, at({ owned: 2 }));
    expect(by('challenge-end')?.textContent).toContain('Випробування пройдено!');
    // What the table shows later does not take the result back.
    show(r, at({ owned: 0, round: 9 }));
    expect(by('challenge-end')?.textContent).toContain('Випробування пройдено!');
    expect(r.onEnd).toHaveBeenCalledTimes(1);
    expect(passedChallenges()).toEqual(['group']);
    act(() => by('challenge-main')?.click());
    expect(r.onStart).toHaveBeenCalledExactlyOnceWith('build');
  });

  it('out of rounds or out of the game is not passed and offers it again', () => {
    const r = run();
    show(r, at({ round: 9 }));
    expect(by('challenge-end')?.textContent).toContain('Цього разу не вийшло');
    expect(by('challenge-end')?.textContent).toContain('Група: 1 з 2');
    expect(passedChallenges()).toEqual([]);
    act(() => by('challenge-main')?.click());
    expect(r.onStart).toHaveBeenCalledExactlyOnceWith('group');
  });

  it('a bankruptcy says so', () => {
    show(run(), at({ out: true }));
    expect(by('challenge-end')?.textContent).toContain('банкрутство');
  });
});
