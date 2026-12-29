// @vitest-environment jsdom
/** Spec §25 З680: the desktop shell shows «Твій хід» without a service worker, and the switch turns it off. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { NotificationsSetting } from '../settings/NotificationsSetting.tsx';
import { useYourTurnNotice } from './useYourTurnNotice.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class FakeNotification {
  static permission = 'granted';
  static all: FakeNotification[] = [];
  onclick: (() => void) | null = null;
  closed = false;
  readonly body: string;
  constructor(_title: string, options: { body: string }) {
    this.body = options.body;
    FakeNotification.all.push(this);
  }
  close(): void {
    this.closed = true;
  }
}

let host: HTMLDivElement;
let root: Root;
let yourTurn: boolean;
let visibility: string;

const settle = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await act(() => new Promise<void>((r) => setTimeout(r, 0)));
};
const open = (): string[] => FakeNotification.all.filter((n) => !n.closed).map((n) => n.body);

function Probe({ myTurn }: { readonly myTurn: boolean }) {
  useYourTurnNotice(myTurn, 'Твій хід');
  return null;
}
const turn = async (myTurn: boolean): Promise<void> => {
  act(() => root.render(<Probe myTurn={myTurn} />));
  await settle();
};
const settings = async (): Promise<void> => {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <NotificationsSetting />
      </I18nProvider>,
    ),
  );
  await settle();
};
const toggle = (): HTMLInputElement | null =>
  host.querySelector<HTMLInputElement>('[data-testid="push-yourTurn"]');

beforeEach(() => {
  yourTurn = true;
  visibility = 'hidden';
  FakeNotification.all = [];
  FakeNotification.permission = 'granted';
  localStorage.setItem('rollisle.session', 'tok');
  vi.stubGlobal('Notification', FakeNotification);
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (url, init) => {
      if (String(url).endsWith('/api/push/key'))
        return Response.json({ publicKey: 'B'.repeat(87) });
      if (init?.method === 'PUT')
        yourTurn = (JSON.parse(String(init.body)) as { yourTurn: boolean }).yourTurn;
      return Response.json({ friends: true, weekly: true, yourTurn, subscribed: false });
    }),
  );
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Chrome/152 RollisleApp/1.1');
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  Reflect.deleteProperty(document, 'visibilityState');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

it('shows it in a hidden window, a tap asks for the window, and it goes with the turn', async () => {
  const opened = vi.spyOn(window, 'open').mockReturnValue(null);
  await turn(false);
  expect(open()).toEqual([]);
  await turn(true);
  expect(open()).toEqual(['Твій хід']);
  FakeNotification.all[0]?.onclick?.();
  expect(opened).toHaveBeenCalledWith(location.href, 'rollisle-front');
  await turn(false);
  expect(open()).toEqual([]);
});

it('goes once the window is back, and does not show in a visible one', async () => {
  await turn(true);
  visibility = 'visible';
  document.dispatchEvent(new Event('visibilitychange'));
  await settle();
  expect(open()).toEqual([]);
  await turn(false);
  await turn(true);
  expect(FakeNotification.all).toHaveLength(1);
});

it('the switch in Settings turns it off', async () => {
  await settings();
  expect(toggle()?.checked).toBe(true);
  expect(host.textContent).toContain('Застосунок сповіщає лише про твій хід');
  await act(async () => toggle()?.click());
  await settle();
  expect(toggle()?.checked).toBe(false);
  expect(yourTurn).toBe(false);
  act(() => root.unmount());
  root = createRoot(host);
  await turn(false);
  await turn(true);
  expect(FakeNotification.all).toEqual([]);
});

it('an older shell shows nothing and has no switch', async () => {
  FakeNotification.permission = 'denied';
  await turn(true);
  expect(FakeNotification.all).toEqual([]);
  act(() => root.unmount());
  root = createRoot(host);
  await settings();
  expect(toggle()).toBeNull();
  expect(host.textContent).toContain('У застосунку сповіщень поки немає');
});
