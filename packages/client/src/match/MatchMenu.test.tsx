// @vitest-environment jsdom
/** UI redesign M2: «☰» opens the match menu; «Здатися» and «Вийти» ask in a ConfirmModal before they act. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

const byTestId = (id: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const button = (scope: ParentNode, name: string): HTMLButtonElement | undefined =>
  [...scope.querySelectorAll('button')].find((b) => b.textContent?.trim() === name);
const click = (el: HTMLElement | null | undefined): void => {
  expect(el).toBeTruthy();
  act(() => el?.click());
};

function renderMenu(playing: boolean, running = playing, withLabels = true) {
  const onSurrender = vi.fn();
  const onLeave = vi.fn();
  act(() =>
    root.render(
      <MatchMenu
        config={null}
        playing={playing}
        running={running}
        withLabels={withLabels}
        onSurrender={onSurrender}
        onLeave={onLeave}
      />,
    ),
  );
  return { onSurrender, onLeave };
}

describe('MatchMenu', () => {
  it('opens from «☰» with the settings and «Як грати»', () => {
    renderMenu(true);
    const open = byTestId('menu-open');
    expect(open?.getAttribute('aria-label')).toBe('Меню');
    expect(open?.getAttribute('aria-expanded')).toBe('false');
    click(open);
    expect(open?.getAttribute('aria-expanded')).toBe('true');
    const menu = byTestId('match-menu');
    expect(menu?.querySelector('[data-testid="sound-settings"]')).not.toBeNull();
    expect(menu?.querySelector('[data-testid="motion-settings"]')).not.toBeNull();
    expect(menu?.querySelector('[data-testid="label-density"]')).not.toBeNull();
    expect(menu?.querySelector('[data-testid="how-to-play"]')).not.toBeNull();
  });

  it('has «Розмір тексту» and «Для лівої руки», so large text can be undone without leaving (scenario r1 g7 H2)', () => {
    renderMenu(true);
    click(byTestId('menu-open'));
    const menu = byTestId('match-menu');
    expect(menu?.querySelector('[data-testid="text-scale-setting"]')).not.toBeNull();
    expect(menu?.querySelector('[data-testid="left-hand-setting"]')).not.toBeNull();
  });

  it('«Здатися» acts only after the modal confirms; «Скасувати» does nothing', () => {
    const { onSurrender, onLeave } = renderMenu(true);
    click(byTestId('menu-open'));
    const menu = byTestId('match-menu');
    if (menu === null) throw new Error('no menu');
    click(button(menu, 'Здатися'));
    expect(byTestId('match-confirm')?.textContent).toContain('майно піде на аукціон');
    click(byTestId('match-confirm-cancel'));
    expect(onSurrender).not.toHaveBeenCalled();

    click(button(menu, 'Здатися'));
    click(byTestId('match-confirm-confirm'));
    expect(onSurrender).toHaveBeenCalledTimes(1);
    expect(onLeave).not.toHaveBeenCalled();
  });

  it('«Вийти» names its own consequence', () => {
    const { onSurrender, onLeave } = renderMenu(true);
    click(byTestId('menu-open'));
    const menu = byTestId('match-menu');
    if (menu === null) throw new Error('no menu');
    click(button(menu, 'Вийти'));
    expect(byTestId('match-confirm')?.textContent).toContain('за тебе гратиме бот');
    click(byTestId('match-confirm-confirm'));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(onSurrender).not.toHaveBeenCalled();
  });

  it('a seat that no longer plays sees no «Здатися» or «Вийти»', () => {
    renderMenu(false);
    click(byTestId('menu-open'));
    const menu = byTestId('match-menu');
    if (menu === null) throw new Error('no menu');
    expect(button(menu, 'Здатися')).toBeUndefined();
    expect(button(menu, 'Вийти')).toBeUndefined();
  });

  it('a seat that is out of a running match can still leave, not surrender', () => {
    const { onLeave } = renderMenu(false, true);
    click(byTestId('menu-open'));
    const menu = byTestId('match-menu');
    if (menu === null) throw new Error('no menu');
    expect(button(menu, 'Здатися')).toBeUndefined();
    click(button(menu, 'Вийти'));
    click(byTestId('match-confirm-confirm'));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('leaves the labels row out where the board shows its own', () => {
    renderMenu(true, true, false);
    click(byTestId('menu-open'));
    expect(byTestId('match-menu')?.querySelector('[data-testid="label-density"]')).toBeNull();
  });

  it('with motion on, focus goes back to «☰» after a confirmed «Здатися»', async () => {
    document.documentElement.dataset['motion'] = 'normal';
    renderMenu(true);
    const open = byTestId('menu-open');
    act(() => open?.focus());
    click(open);
    const menu = byTestId('match-menu');
    if (menu === null) throw new Error('no menu');
    click(button(menu, 'Здатися'));
    click(byTestId('match-confirm-confirm'));
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(byTestId('match-menu')).toBeNull();
    expect(document.activeElement).toBe(open);
  });
});
