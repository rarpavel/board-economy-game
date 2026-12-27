// @vitest-environment jsdom
/**
 * Scenario audit r3 group 3 L-6: a player who moves the game here with a transfer code answered «Вперше в такій
 * грі?» on the old device: the onboarding ends as a returning player, so the hub does not ask again.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Onboarding } from './Onboarding.tsx';

vi.mock('../app/endpoint.ts', () => ({
  ENDPOINT: 'http://test',
  TOKENS: { get: async () => null, set: async () => undefined, clear: async () => undefined },
}));
vi.mock('../net/sessionTransfer.ts', () => ({
  normalizeTransferCode: (s: string) => s,
  claimSession: async () => ({ ok: true, token: 'moved' }),
}));
vi.mock('../analytics/instance.ts', () => ({ analytics: () => ({ track: () => undefined }) }));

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

const button = (name: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent === name);

it('a transfer code ends the onboarding as a returning player', async () => {
  const onDone = vi.fn();
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Onboarding onDone={onDone} />
      </I18nProvider>,
    ),
  );
  act(() => button('Українська')?.click());
  act(() => button('Переношу гру зі старого пристрою')?.click());
  const input = host.querySelector<HTMLInputElement>('[data-testid="transfer-input"]');
  expect(input).not.toBeNull();
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
      input,
      'ABCD2345',
    );
    input?.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => button('Перенести сюди')?.click());
  expect(onDone).toHaveBeenCalledWith(true);
});
