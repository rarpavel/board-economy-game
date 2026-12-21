// @vitest-environment jsdom
/** Redesign line E: money, portrait and dock slots render their states and stay accessible. */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/I18nProvider.tsx';
import { DockSlot, Money, Portrait } from './index.ts';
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

describe('Portrait', () => {
  it('shows the role art when there is one, initials otherwise', () => {
    render(
      <>
        <Portrait player={1} src="/a.svg" initials="A" />
        <Portrait player={2} initials="B" />
      </>,
    );
    const [a, b] = host.querySelectorAll('.rl2-portrait');
    expect(a?.querySelector('img')?.getAttribute('src')).toBe('/a.svg');
    expect(b?.querySelector('.initials')?.textContent).toBe('B');
    expect((a as HTMLElement | undefined)?.style.getPropertyValue('--pc')).toBe('var(--player-1)');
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
