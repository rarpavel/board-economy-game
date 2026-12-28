// @vitest-environment jsdom
/** Spec 121 decision 6 (§25 З820): a 13–17 player gets no weekly push, so Settings shows no switch for it. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { NotificationsSetting } from '../settings/NotificationsSetting.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  localStorage.setItem('rollisle.session', 'tok');
  const reg = { pushManager: { getSubscription: async () => ({}) } };
  vi.stubGlobal('PushManager', function PushManager() {});
  vi.stubGlobal('Notification', { permission: 'granted' });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: Promise.resolve(reg), getRegistration: async () => reg },
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
  localStorage.clear();
});

async function switches(minor: boolean): Promise<string[]> {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (url) =>
      String(url).endsWith('/api/push/key')
        ? Response.json({ publicKey: 'B'.repeat(87) })
        : Response.json({
            friends: true,
            weekly: true,
            yourTurn: true,
            subscribed: true,
            ...(minor ? { minor: true } : {}),
          }),
    ),
  );
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <NotificationsSetting />
      </I18nProvider>,
    ),
  );
  for (let i = 0; i < 6; i++) await act(() => new Promise<void>((r) => setTimeout(r, 0)));
  return [...host.querySelectorAll('input[data-testid^="push-"]')].map(
    (e) => e.getAttribute('data-testid') ?? '',
  );
}

it('13–17: «Твій хід» and «Друзі» only', async () => {
  expect(await switches(true)).toEqual(['push-yourTurn', 'push-friends']);
});

it('an adult keeps all three', async () => {
  expect(await switches(false)).toEqual(['push-yourTurn', 'push-friends', 'push-weekly']);
});
