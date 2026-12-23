// @vitest-environment jsdom
/** Retention audit M6: a solo player learns in the menu that closing the game pauses the match. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MatchMenu } from './MatchMenu.tsx';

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

const open = (soloPause: boolean | undefined, playing = true): void => {
  act(() =>
    root.render(
      <MatchMenu
        config={null}
        playing={playing}
        running
        {...(soloPause === undefined ? {} : { soloPause })}
        onSurrender={() => {}}
        onLeave={() => {}}
      />,
    ),
  );
  act(() => document.querySelector<HTMLElement>('[data-testid="menu-open"]')?.click());
};
const note = () => document.querySelector('[data-testid="solo-pause-note"]');

describe('MatchMenu solo pause note', () => {
  it('shows the 30-minute pause to the only person against bots', () => {
    open(true);
    expect(note()?.textContent).toBe(
      'Можна просто закрити гру: партія з ботами почекає тебе до 30 хв.',
    );
  });
  it('says nothing in a room with other people', () => {
    open(false);
    expect(note()).toBeNull();
    act(() => root.unmount());
    root = createRoot(host);
    open(undefined);
    expect(note()).toBeNull();
  });
  it('says nothing to a spectator of a solo match', () => {
    open(true, false);
    expect(note()).toBeNull();
  });
});
