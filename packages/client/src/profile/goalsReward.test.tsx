// @vitest-environment jsdom
/** Clarity audit r4 M18 (spec §25 З444): each open goal names its XP, and a free replacement says it is free. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { parseGoals, type GoalsView } from '../net/goals.ts';
import { Goals } from './Goals.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const body = (over: object = {}) => ({
  week: '2026-W52',
  goals: [
    { slot: 0, id: 'W01', group: 'game', target: 3, progress: 1, done: false },
    { slot: 1, id: 'W02', group: 'game', target: 1, progress: 1, done: true },
  ],
  canReplace: true,
  resetsAt: '2026-12-28T00:00:00.000Z',
  ...over,
});
const show = (view: GoalsView) =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Goals view={view} busy={false} onReplace={() => undefined} />
      </I18nProvider>,
    ),
  );
const all = (id: string) => [...host.querySelectorAll(`[data-testid=${id}]`)];

describe('goal reward and free replacement', () => {
  it('the server XP stands beside the open goal only', () => {
    const view = parseGoals(body({ goalXp: 60 }));
    if (view === null) throw new Error('no view');
    expect(view.goalXp).toBe(60);
    show(view);
    expect(all('goal-reward').map((e) => e.textContent)).toEqual(['+60 XP']);
    expect(all('goal-replace-free')[0]?.textContent).toBe(
      'Одну ціль на тиждень можна замінити безплатно',
    );
  });
  it('an older server without goalXp shows no reward; a used replacement no free line', () => {
    const view = parseGoals(body({ canReplace: false }));
    if (view === null) throw new Error('no view');
    expect(view.goalXp).toBeUndefined();
    show(view);
    expect(all('goal-reward')).toHaveLength(0);
    expect(all('goal-replace-free')).toHaveLength(0);
  });
});
