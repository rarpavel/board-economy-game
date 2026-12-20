// @vitest-environment jsdom
/** Redesign line E: money, player capsule, HUD bar and dock render their states and stay accessible. */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/I18nProvider.tsx';
import { Dock, DockSlot, DockStatus, HudBar, Money, PlayerChip, TimerBar } from './index.ts';
import { KitSection } from './kit.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function render(node: ReactNode): void {
  act(() => root.render(<I18nProvider locale="uk">{node}</I18nProvider>));
}

const $ = (sel: string): HTMLElement => {
  const el = host.querySelector<HTMLElement>(sel);
  if (el === null) throw new Error(`no ${sel}`);
  return el;
};

describe('Money', () => {
  it('formats for the locale with a coin', () => {
    render(<Money amount={1800} />);
    expect($('.rl2-money').textContent).toBe('1\u00a0800');
    expect($('.rl2-money .rl2-coin').getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps the sign next to the colour in delta mode', () => {
    render(
      <>
        <Money amount={120} signed testId="up" />
        <Money amount={-80} signed testId="down" />
        <Money amount={0} signed testId="zero" />
      </>,
    );
    expect($('[data-testid=up]').textContent).toBe('+120');
    expect($('[data-testid=up]').classList).toContain('plus');
    expect($('[data-testid=down]').textContent).toBe('−80');
    expect($('[data-testid=down]').classList).toContain('minus');
    expect($('[data-testid=zero]').className).not.toMatch(/plus|minus/);
  });

  it('speaks its label as one unit', () => {
    render(<Money amount={5} label="cash 5" />);
    expect($('.rl2-money').getAttribute('role')).toBe('img');
    expect($('.rl2-money').getAttribute('aria-label')).toBe('cash 5');
  });
});

describe('PlayerChip', () => {
  it('marks the own capsule and the active turn', () => {
    render(
      <div role="list">
        <PlayerChip
          player={1}
          nick="A"
          cash={1800}
          me
          meLabel="Me"
          turn
          label="A, me"
          initials="A"
        />
        <PlayerChip player={2} nick="B" cash={1860} label="B" initials="B" />
      </div>,
    );
    const [mine, other] = host.querySelectorAll<HTMLElement>('.rl2-pl');
    expect(mine?.classList).toContain('me');
    expect(mine?.classList).toContain('turn');
    expect(mine?.getAttribute('aria-current')).toBe('true');
    expect(mine?.querySelector('.tag')?.textContent).toBe('Me');
    expect(mine?.getAttribute('aria-label')).toBe('A, me');
    expect(other?.getAttribute('aria-current')).toBeNull();
    expect(other?.querySelector('.tag')).toBeNull();
    expect(mine?.style.getPropertyValue('--pc')).toBe('');
    expect(mine?.querySelector<HTMLElement>('.rl2-portrait')?.style.getPropertyValue('--pc')).toBe(
      'var(--player-1)',
    );
  });

  it('shows the role art when there is one, initials otherwise', () => {
    render(
      <div role="list">
        <PlayerChip player={1} nick="A" cash={1} portrait="/a.svg" label="A" initials="A" />
        <PlayerChip player={2} nick="B" cash={1} label="B" initials="B" />
      </div>,
    );
    const [a, b] = host.querySelectorAll('.rl2-portrait');
    expect(a?.querySelector('img')?.getAttribute('src')).toBe('/a.svg');
    expect(b?.querySelector('.initials')?.textContent).toBe('B');
  });

  it('is one 44 pt target with the summary as its name when it opens the player card', () => {
    const onSelect = vi.fn();
    render(
      <div role="list">
        <PlayerChip
          player={3}
          nick="C"
          cash={0}
          label="C, cash 0"
          onSelect={onSelect}
          layout="row"
        />
      </div>,
    );
    const hit = $('.rl2-pl > button.hit');
    expect(hit.getAttribute('aria-label')).toBe('C, cash 0');
    expect($('.rl2-pl').getAttribute('aria-label')).toBeNull();
    act(() => hit.click());
    expect(onSelect).toHaveBeenCalledOnce();
    // The summary is the only name: the visible text is not read a second time.
    expect($('.rl2-pl > .body').getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelectorAll('.rl2-money')).toHaveLength(1);
  });
});

describe('HudBar', () => {
  it('shows round, clamped progress, clock caption and the menu', () => {
    const onMenu = vi.fn();
    render(
      <HudBar
        label="state"
        place="2nd"
        event="x2"
        round="R7"
        progress={1.4}
        clock="23:10"
        clockCaption="left"
        menu={{ label: 'menu', icon: <svg />, onClick: onMenu, badge: 0 }}
      />,
    );
    expect($('header.rl2-hud').getAttribute('aria-label')).toBe('state');
    expect($('.rl2-hud .bar > span').style.width).toBe('100%');
    expect($('.rl2-hud .round small').textContent).toBe('left');
    expect($('.rl2-hud .clock').textContent).toBe('23:10');
    expect($('.rl2-pill.honey').textContent).toBe('x2');
    const menu = $('button.rl2-ibtn');
    expect(menu.getAttribute('aria-label')).toBe('menu');
    expect(menu.getAttribute('aria-haspopup')).toBe('dialog');
    expect(menu.querySelector('.rl2-count')).toBeNull();
    act(() => menu.click());
    expect(onMenu).toHaveBeenCalledOnce();
  });

  it('speaks the menu badge and opens a menu when asked', () => {
    render(
      <HudBar
        label="s"
        round="R1"
        progress={Number.NaN}
        menu={{ label: 'm', icon: null, onClick: () => undefined, badge: 2, popup: 'menu' }}
      />,
    );
    expect($('.rl2-hud .bar > span').style.width).toBe('0%');
    expect($('.rl2-ibtn').getAttribute('aria-label')).toBe('m, 2');
    expect($('.rl2-ibtn').getAttribute('aria-haspopup')).toBe('menu');
  });

  it('drops the bar without progress', () => {
    render(
      <HudBar
        label="s"
        round="R1"
        menu={{ label: 'm', icon: null, onClick: () => undefined, badge: 2 }}
      />,
    );
    expect(host.querySelector('.bar')).toBeNull();
    expect($('.rl2-ibtn .rl2-count').textContent).toBe('2');
  });
});

describe('Dock', () => {
  it('keeps the hero slot whether it holds the button or the status', () => {
    render(
      <>
        <Dock
          testId="mine"
          hero={<button type="button">roll</button>}
          timer={<TimerBar left={-1} />}
        />
        <Dock
          testId="theirs"
          hero={<DockStatus>turn: B</DockStatus>}
          slots={<span />}
          slotsLabel="actions"
        />
      </>,
    );
    expect($('[data-testid=mine] > .hero > .main > button').textContent).toBe('roll');
    expect($('[data-testid=mine] .rl2-tbar > span').style.width).toBe('0%');
    expect(host.querySelector('[data-testid=mine] .slots')).toBeNull();
    // The timer row is there even without a timer, so the hero keeps its place.
    expect($('[data-testid=theirs] > .hero > .timer').childElementCount).toBe(0);
    expect($('[data-testid=theirs] > .hero > .main > .rl2-status').textContent).toBe('turn: B');
  });

  it('labels the slot group and shows the status politely', () => {
    render(<Dock hero={<DockStatus>turn: B</DockStatus>} slots={<span />} slotsLabel="actions" />);
    expect($('.slots').getAttribute('role')).toBe('group');
    expect($('.slots').getAttribute('aria-label')).toBe('actions');
    expect($('.rl2-status').getAttribute('role')).toBe('status');
  });
});

describe('DockSlot', () => {
  it('stays tappable when unavailable so the screen can say why', () => {
    const onClick = vi.fn();
    render(<DockSlot icon={<svg />} label="Build" unavailable onClick={onClick} />);
    const b = $('button.rl2-slot');
    expect(b.getAttribute('aria-disabled')).toBe('true');
    act(() => b.click());
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('does nothing when disabled', () => {
    const onClick = vi.fn();
    render(<DockSlot icon={<svg />} label="Build" disabled onClick={onClick} />);
    act(() => $('button.rl2-slot').click());
    expect(onClick).not.toHaveBeenCalled();
  });

  it('speaks the badge, the key and the open state', () => {
    render(
      <DockSlot
        icon={<svg />}
        label="Assets"
        badge={3}
        badgeLabel="3 new"
        kbd="M"
        pressed
        onClick={() => undefined}
      />,
    );
    const b = $('button.rl2-slot');
    expect(b.getAttribute('aria-label')).toBe('Assets, 3 new');
    expect(b.getAttribute('aria-keyshortcuts')).toBe('M');
    expect(b.getAttribute('aria-pressed')).toBe('true');
    expect($('.rl2-count').textContent).toBe('3');
  });

  it('speaks the bare count without a badge label', () => {
    render(<DockSlot icon={<svg />} label="Assets" badge={3} onClick={() => undefined} />);
    expect($('button.rl2-slot').getAttribute('aria-label')).toBe('Assets, 3');
  });

  it('has no badge at zero and no name override without one', () => {
    render(
      <DockSlot icon={<svg />} label="Log" badge={0} badgeLabel="none" onClick={() => undefined} />,
    );
    expect(host.querySelector('.rl2-count')).toBeNull();
    expect($('button.rl2-slot').getAttribute('aria-label')).toBeNull();
    expect($('button.rl2-slot').getAttribute('aria-pressed')).toBeNull();
  });
});

describe('kit section', () => {
  it('renders every state from the catalogue', () => {
    render(<KitSection />);
    expect($('[data-testid=kit-hud]').classList).toContain('kit-block');
    expect(host.querySelectorAll('.rl2-dock')).toHaveLength(2);
  });
});
