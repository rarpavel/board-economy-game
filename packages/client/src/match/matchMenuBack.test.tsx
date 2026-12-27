// @vitest-environment jsdom
/**
 * Scenario audit r5 group 3 L-4 (spec §25 З429): the browser's «Назад» mid-match took the player out of the game
 * without a word. Now it asks as «Вийти» does.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { MatchMenu } from './MatchMenu.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  document.documentElement.dataset['motion'] = 'none';
  history.replaceState(null, '');
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  delete document.documentElement.dataset['motion'];
});

const confirmBox = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('[data-testid="match-confirm"]');

function render(playing: boolean, onLeave: () => void): void {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <MatchMenu
          config={null}
          playing={playing}
          running
          onSurrender={() => {}}
          onLeave={onLeave}
        />
      </I18nProvider>,
    ),
  );
}

it('«Назад» while playing asks «Вийти»; «Скасувати» stays and keeps the guard', () => {
  const onLeave = vi.fn();
  const push = vi.spyOn(history, 'pushState');
  render(true, onLeave);
  expect(push).toHaveBeenCalledTimes(1);
  expect(confirmBox()).toBeNull();
  act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
  expect(confirmBox()?.textContent).toContain('Вийти');
  // The entry is back for the next «Назад».
  expect(push).toHaveBeenCalledTimes(2);
  act(() => document.querySelector<HTMLElement>('[data-testid="match-confirm-cancel"]')?.click());
  expect(onLeave).not.toHaveBeenCalled();
  push.mockRestore();
});

it('«Вийти» in that question leaves', () => {
  const onLeave = vi.fn();
  render(true, onLeave);
  act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
  act(() => document.querySelector<HTMLElement>('[data-testid="match-confirm-confirm"]')?.click());
  expect(onLeave).toHaveBeenCalledTimes(1);
});

it('one already out of the game is not held', () => {
  const push = vi.spyOn(history, 'pushState');
  render(false, () => {});
  act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
  expect(push).not.toHaveBeenCalled();
  expect(confirmBox()).toBeNull();
  push.mockRestore();
});

it('out of the game (surrender, match end): the entry is handed to the hub, and a next match takes it again', () => {
  const push = vi.spyOn(history, 'pushState');
  render(true, () => {});
  expect(push).toHaveBeenCalledTimes(1);
  render(false, () => {});
  expect(history.state).toEqual({ rlHubScreen: true, rlMatchSpent: true });
  render(true, () => {});
  // No second entry for the next «Назад» to pass through.
  expect(push).toHaveBeenCalledTimes(1);
  expect(history.state).toEqual({ rlMatchGuard: true });
  push.mockRestore();
});
