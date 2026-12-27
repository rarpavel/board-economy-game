// @vitest-environment jsdom
/** Issue 100 (spec §25 З491): a rules card counts once while it stands; «Нагадаємо» counts each card and the skip. */
import { act, StrictMode, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Remind } from '../onboarding/Remind.tsx';
import { CardSeen } from './CardSeen.tsx';
import { analytics } from './instance.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let seen: unknown[];
beforeEach(() => {
  seen = [];
  vi.spyOn(analytics(), 'track').mockImplementation((name, props) => {
    seen.push([name, props]);
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});
const render = (el: ReactNode) =>
  act(() =>
    root.render(
      <StrictMode>
        <I18nProvider locale="uk">{el}</I18nProvider>
      </StrictMode>,
    ),
  );
const press = (name: string) =>
  act(() => [...host.querySelectorAll('button')].find((b) => b.textContent === name)?.click());

it('one card, once', () => {
  render(<CardSeen card="goal" />);
  render(<CardSeen card="goal" />);
  expect(seen).toEqual([['rules_card_view', { card: 'goal', action: 'view' }]]);
});

it('«Нагадаємо»: each card shown, and where it was skipped', () => {
  const done = vi.fn();
  render(<Remind onDone={done} />);
  press('Далі');
  press('Пропустити');
  expect(seen).toEqual([
    ['rules_card_view', { card: 'remind_1', action: 'view' }],
    ['rules_card_view', { card: 'remind_2', action: 'view' }],
    ['rules_card_view', { card: 'remind_2', action: 'skip' }],
  ]);
  expect(done).toHaveBeenCalledOnce();
});
