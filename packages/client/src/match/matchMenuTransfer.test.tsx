// @vitest-environment jsdom
/** Scenario audit r3 group 3 L-5: «Перейти на інший пристрій» is in the match menu too, not only in hub settings. */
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

it('the match menu offers moving to another device', async () => {
  await act(async () =>
    root.render(
      <MatchMenu config={null} playing running onSurrender={() => {}} onLeave={() => {}} />,
    ),
  );
  await act(async () => document.querySelector<HTMLElement>('[data-testid="menu-open"]')?.click());
  const menu = document.querySelector('[data-testid="match-menu"]');
  expect(menu?.textContent).toContain('Перейти на інший пристрій');
});
