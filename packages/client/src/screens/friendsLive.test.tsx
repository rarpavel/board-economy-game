// @vitest-environment jsdom
/** Scenario audit g6 G2-H2: a friend request shows on an open «Друзі» and as a badge on the hub's «Друзі». */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { FriendsApi } from '../net/friends.ts';
import { Friends, FRIENDS_POLL_MS } from './Friends.tsx';
import { HubTabBar } from './HubNav.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const REQ = '0f8fad5b-d9cb-469f-a165-70867728950e';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  localStorage.setItem('rollisle.session', 'tok');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
  vi.useRealTimers();
});

const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await act(async () => Promise.resolve());
};

describe('friend requests arrive live (g6 G2-H2)', () => {
  it('an open «Друзі» shows a new request within a poll and reports the count', async () => {
    let incoming: { id: string; nick: string; tag: number }[] = [];
    const fetchFn = vi.fn<typeof fetch>(async () =>
      Response.json({ code: 'ABCD34', tag: 5, friends: [], incoming }),
    );
    const onRequests = vi.fn<(n: number) => void>();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Friends onBack={() => {}} fetchFn={fetchFn} onRequests={onRequests} />
        </I18nProvider>,
      ),
    );
    await flush();
    expect(host.querySelector('[data-testid=incoming]')).toBeNull();
    expect(onRequests).toHaveBeenLastCalledWith(0);
    incoming = [{ id: REQ, nick: 'Їжак', tag: 12 }];
    await act(async () => vi.advanceTimersByTimeAsync(FRIENDS_POLL_MS));
    await flush();
    expect(host.querySelector('[data-testid=incoming]')?.textContent).toContain('Їжак #0012');
    expect(onRequests).toHaveBeenLastCalledWith(1);
  });

  it('the inbox answer counts the requests', async () => {
    const api = new FriendsApi('https://s', 'tok', async () =>
      Response.json({ requests: [{ id: REQ }, { id: 'x' }], invites: [] }),
    );
    expect(await api.inboxWithRequests()).toEqual({ invites: [], requests: 2 });
    expect(await api.inbox()).toEqual([]);
  });

  it('the bar marks «Друзі» with the count and screen reader text', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <HubTabBar current="play" onSelect={() => {}} requests={2} />
        </I18nProvider>,
      ),
    );
    const friends = host.querySelector('[data-testid=open-friends]');
    expect(friends?.querySelector('.rl-nav-badge')?.textContent).toBe('2');
    expect(friends?.textContent).toContain('Запити в друзі: 2');
  });
});
