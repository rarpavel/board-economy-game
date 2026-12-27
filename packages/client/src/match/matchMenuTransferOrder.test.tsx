// @vitest-environment jsdom
/** Scenario audit r4 group 3 L-3: «Перейти на інший пристрій» comes before the sound and game settings in the menu. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MatchMenu } from './MatchMenu.tsx';

vi.mock('../app/endpoint.ts', () => ({
  ENDPOINT: 'http://test',
  TOKENS: { get: async () => 'guest', set: async () => undefined, clear: async () => undefined },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  document.documentElement.dataset['motion'] = 'none';
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  delete document.documentElement.dataset['motion'];
});

it('moving to another device is above the settings', async () => {
  await act(async () =>
    root.render(
      <MatchMenu config={null} playing running onSurrender={() => {}} onLeave={() => {}} />,
    ),
  );
  await act(async () => document.querySelector<HTMLElement>('[data-testid="menu-open"]')?.click());
  const menu = document.querySelector('[data-testid="match-menu"]');
  const transfer = menu?.querySelector('[data-testid="menu-transfer"]');
  const text = menu?.textContent ?? '';
  expect(transfer?.textContent).toContain('Перейти на інший пристрій');
  expect(text.indexOf('Перейти на інший пристрій')).toBeLessThan(text.indexOf('Звук'));
});
