// @vitest-environment jsdom
/**
 * Scenario audit r1 group 4 M4: on a desktop (no share sheet) «Копіювати» gave only the six letters of the code; the
 * `/f/` link that opens «Додати» with the code filled can be copied too.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Friends } from './Friends.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const writeText = vi.fn<(text: string) => Promise<void>>(async () => undefined);
beforeEach(() => {
  localStorage.setItem('rollisle.session', 'tok');
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
});
const flush = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};

it('without the share sheet «Копіювати посилання» copies the /f/ link', async () => {
  expect(typeof navigator.share).not.toBe('function');
  const fetchFn = vi.fn<typeof fetch>(async (url) =>
    String(url).endsWith('/recent')
      ? Response.json({ players: [] })
      : Response.json({ code: 'D7RU3N', tag: 1, friends: [], incoming: [] }),
  );
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Friends onBack={() => {}} fetchFn={fetchFn} />
      </I18nProvider>,
    ),
  );
  await flush();
  const button = host.querySelector<HTMLButtonElement>('[data-testid="copy-friend-link"]');
  expect(button?.textContent).toBe('Копіювати посилання');
  await act(async () => button?.click());
  await flush();
  expect(writeText).toHaveBeenCalledWith(`${location.origin}/f/D7RU3N`);
  expect(button?.textContent).toBe('Скопійовано');
});
