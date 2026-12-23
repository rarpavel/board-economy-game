// @vitest-environment jsdom
/**
 * Scenario audit r1 group 4 H1: the host looked for «Покликати друга» in «☰» and found nothing; it lived only in a bot's
 * avatar card. The match menu now has it, with how long it works, and «Реванш разом» with the reason once it is over.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatchMenu, type MatchMenuProps } from './MatchMenu.tsx';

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

const byTestId = (id: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

function openMenu(extra: Partial<MatchMenuProps>): void {
  act(() =>
    root.render(
      <MatchMenu config={null} playing onSurrender={vi.fn()} onLeave={vi.fn()} {...extra} />,
    ),
  );
  act(() => byTestId('menu-open')?.click());
}

describe('«Покликати друга» in the match menu (scenario audit r1 group 4 H1)', () => {
  it('lists each bot seat a friend can take, says until when, and calls for the tapped one', () => {
    const onCallFriend = vi.fn();
    openMenu({
      callSeats: [
        { seat: 1, name: 'Бот 2' },
        { seat: 3, name: 'Бот 4' },
      ],
      onCallFriend,
    });
    const section = byTestId('menu-call');
    expect(section?.textContent).toContain(
      'Друг може сісти на місце бота, доки не минула половина часу партії',
    );
    const seats = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-testid="menu-call-friend"]'),
    ];
    expect(seats.map((b) => b.textContent)).toEqual(['Замість: Бот 2', 'Замість: Бот 4']);
    act(() => seats[1]?.click());
    expect(onCallFriend).toHaveBeenCalledWith(3);
  });

  it('after the window: why a seat can no longer be given, and «Реванш разом»', () => {
    const onRematchTogether = vi.fn();
    openMenu({ callSeats: [], onCallFriend: vi.fn(), onRematchTogether });
    expect(byTestId('menu-call-friend')).toBeNull();
    expect(byTestId('menu-call')?.textContent).toContain('Половина часу партії минула');
    act(() => byTestId('menu-rematch-together')?.click());
    expect(onRematchTogether).toHaveBeenCalledOnce();
  });

  it('is absent when nobody can be called (no bot seat, «Перша гра», a spectator)', () => {
    openMenu({ callSeats: [], onCallFriend: vi.fn() });
    expect(byTestId('menu-call')).toBeNull();
  });
});
