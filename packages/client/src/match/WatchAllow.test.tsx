// @vitest-environment jsdom
/** Spec §25 З930: the host's switch, and what everyone else at the table sees of it. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { parseFriends } from '../net/friends.ts';
import { applyMessage, emptySession } from '../net/session.ts';
import { MatchMenu } from './MatchMenu.tsx';
import { WatchAllow, type Watching } from './WatchAllow.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const show = (watching: Watching, onChange = vi.fn()) => {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <WatchAllow watching={watching} onChange={onChange} />
      </I18nProvider>,
    ),
  );
  return onChange;
};

it('the host switches it', () => {
  const onChange = show({ allowed: false, count: 0, mine: true });
  const input = host.querySelector<HTMLInputElement>('[data-testid="watch-switch"]');
  expect(input?.checked).toBe(false);
  act(() => input?.click());
  expect(onChange).toHaveBeenCalledWith(true);
});

it('the others see that it is on and how many watch, without a switch; off, they see nothing', () => {
  show({ allowed: true, count: 2, mine: false });
  expect(host.textContent).toContain('Друзі можуть дивитися партію');
  expect(host.textContent).toContain('Зараз дивляться: 2');
  expect(host.querySelector('input')).toBeNull();
  show({ allowed: false, count: 0, mine: false });
  expect(host.textContent).toBe('');
});

it('«☰» carries the count for everyone at the table while it is on', () => {
  const menu = (watching: Watching | null) =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <MatchMenu
            config={null}
            playing={false}
            onSurrender={vi.fn()}
            onLeave={vi.fn()}
            watching={watching}
          />
        </I18nProvider>,
      ),
    );
  const badge = () => host.querySelector('[data-testid="watch-badge"]')?.textContent;
  menu({ allowed: true, count: 3, mine: false });
  expect(badge()).toBe('3');
  expect(host.querySelector('[data-testid="menu-open"]')?.getAttribute('aria-label')).toContain(
    'Зараз дивляться: 3',
  );
  menu({ allowed: false, count: 0, mine: true });
  expect(badge()).toBeUndefined();
  menu(null);
  expect(badge()).toBeUndefined();
});

it('the session keeps the newest word of the room', () => {
  const s = applyMessage(emptySession('m1'), {
    type: 'watching',
    allowed: true,
    count: 1,
    mine: false,
  });
  expect(s.watching).toEqual({ allowed: true, count: 1, mine: false });
});

it('a friend row has the match only where the server gave one', () => {
  const friend = { userId: 'u1', nick: 'Леся', tag: null, status: { kind: 'inMatch', minutes: 3 } };
  const view = (row: object) =>
    parseFriends({ code: 'ABCDEF', friends: [row], incoming: [], outgoing: [] })?.friends[0];
  expect(view({ ...friend, watch: 'm1' })?.watch).toBe('m1');
  expect(view(friend)).not.toHaveProperty('watch');
  expect(view({ ...friend, watch: 5 })).not.toHaveProperty('watch');
});
