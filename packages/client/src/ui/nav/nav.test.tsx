// @vitest-environment jsdom
/** Redesign line D: TabBar, SideNav, TopBar, Tabs semantics, keyboard and slots. */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SideNav, TabBar, Tabs, TopBar, tabId, type NavItem } from './index.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Id = 'a' | 'b' | 'c';
const ITEMS: NavItem<Id>[] = [
  { id: 'a', label: 'A', icon: <svg data-testid="icon-a" /> },
  { id: 'b', label: 'B', badge: 2, badgeLabel: '2 new' },
  { id: 'c', label: 'C' },
];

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

const render = (ui: React.ReactNode) => act(() => root.render(ui));
const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('button')];
const key = (el: Element, k: string) =>
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  });

describe.each([
  ['TabBar', TabBar, 'rl-tabbar'],
  ['SideNav', SideNav, 'rl-sidenav'],
] as const)('%s', (_, Nav, cls) => {
  it('is a labelled nav landmark; the current destination is aria-current=page', () => {
    render(<Nav label="Sections" items={ITEMS} current="b" onSelect={() => undefined} />);
    const nav = host.querySelector('nav');
    expect(nav?.getAttribute('aria-label')).toBe('Sections');
    expect(nav?.classList.contains(cls)).toBe(true);
    expect(buttons().map((b) => b.getAttribute('aria-current'))).toEqual([null, 'page', null]);
    // Pages, not tabs: every item is reachable with Tab.
    expect(buttons().every((b) => b.tabIndex === 0 && b.type === 'button')).toBe(true);
  });

  it('selects on click', () => {
    const onSelect = vi.fn();
    render(<Nav label="Sections" items={ITEMS} current="a" onSelect={onSelect} />);
    act(() => buttons()[2]?.click());
    expect(onSelect).toHaveBeenCalledWith('c');
  });

  it('icon and badge are decorative; the badge has screen reader text', () => {
    render(<Nav label="Sections" items={ITEMS} current="a" onSelect={() => undefined} />);
    const [a, b] = buttons();
    expect(
      a?.querySelector('[data-testid="icon-a"]')?.closest('[aria-hidden="true"]'),
    ).not.toBeNull();
    expect(b?.querySelector('.rl-nav-badge')?.getAttribute('aria-hidden')).toBe('true');
    expect(b?.querySelector('.rl-nav-badge')?.textContent).toBe('2');
    expect(b?.querySelector('.rl-nav-sr')?.textContent).toBe('2 new');
  });
});

describe('SideNav slots', () => {
  it('renders brand above and footer below the items', () => {
    render(
      <SideNav
        label="Sections"
        items={ITEMS}
        current="a"
        onSelect={() => undefined}
        brand={<span data-testid="brand" />}
        footer={<button type="button">S</button>}
      />,
    );
    const nav = host.querySelector('nav');
    expect(nav?.firstElementChild?.querySelector('[data-testid="brand"]')).not.toBeNull();
    expect(nav?.lastElementChild?.classList.contains('rl-sidenav-footer')).toBe(true);
  });
});

describe('TopBar', () => {
  it('has an h1 title and no back button by default', () => {
    render(<TopBar title="Profile" actions={<span data-testid="act" />} />);
    expect(host.querySelector('header h1')?.textContent).toBe('Profile');
    expect(buttons()).toHaveLength(0);
    expect(host.querySelector('[data-testid="act"]')).not.toBeNull();
  });

  it('shows a named back button with a CSS chevron, or the icon from the slot', () => {
    const onBack = vi.fn();
    render(<TopBar title="Settings" level={2} onBack={onBack} backLabel="Back" />);
    expect(host.querySelector('h2')?.textContent).toBe('Settings');
    const back = buttons()[0];
    expect(back?.getAttribute('aria-label')).toBe('Back');
    expect(back?.querySelector('.rl-topbar-chevron')).not.toBeNull();
    act(() => back?.click());
    expect(onBack).toHaveBeenCalledOnce();
    render(
      <TopBar
        title="Settings"
        onBack={onBack}
        backLabel="Back"
        backIcon={<svg data-testid="i" />}
      />,
    );
    expect(host.querySelector('.rl-topbar-chevron')).toBeNull();
    expect(host.querySelector('[data-testid="i"]')?.closest('[aria-hidden="true"]')).not.toBeNull();
  });
});

function TabsHarness({ items = ITEMS }: { items?: NavItem<Id>[] }) {
  const [v, setV] = useState<Id>('a');
  return (
    <>
      <Tabs
        label="Panel"
        items={items}
        value={v}
        onChange={setV}
        tone="hud"
        controls="p"
        idPrefix="x"
      />
      <div id="p" role="tabpanel" aria-labelledby={tabId('x', v)}>
        {v}
      </div>
    </>
  );
}

describe('Tabs', () => {
  const tabs = () => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')];

  it('is a labelled tablist; only the selected tab is in the Tab order', () => {
    render(<TabsHarness />);
    const list = host.querySelector('[role="tablist"]');
    expect(list?.getAttribute('aria-label')).toBe('Panel');
    expect(list?.getAttribute('data-tone')).toBe('hud');
    expect(tabs().map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    expect(tabs().map((t) => t.id)).toEqual(['x-tab-a', 'x-tab-b', 'x-tab-c']);
    expect(tabs().every((t) => t.getAttribute('aria-controls') === 'p')).toBe(true);
  });

  it('arrows and Home/End select and move focus; click selects', () => {
    render(<TabsHarness />);
    tabs()[0]?.focus();
    key(tabs()[0] as Element, 'ArrowRight');
    expect(document.activeElement).toBe(tabs()[1]);
    expect(host.querySelector('#p')?.textContent).toBe('b');
    key(tabs()[1] as Element, 'End');
    expect(document.activeElement).toBe(tabs()[2]);
    key(tabs()[2] as Element, 'ArrowRight');
    expect(document.activeElement).toBe(tabs()[0]);
    act(() => tabs()[2]?.click());
    expect(host.querySelector('#p')?.getAttribute('aria-labelledby')).toBe('x-tab-c');
  });

  it('arrows skip a disabled tab', () => {
    render(
      <TabsHarness
        items={[
          { id: 'a', label: 'A' },
          { id: 'b', label: 'B', disabled: true },
          { id: 'c', label: 'C' },
        ]}
      />,
    );
    key(tabs()[0] as Element, 'ArrowRight');
    expect(tabs()[2]?.getAttribute('aria-selected')).toBe('true');
    expect(tabs()[1]?.disabled).toBe(true);
  });

  it('keeps the tablist in the Tab order when the value is not an enabled tab', () => {
    render(
      <Tabs
        label="Panel"
        items={[
          { id: 'a', label: 'A', disabled: true },
          { id: 'b', label: 'B' },
        ]}
        value="a"
        onChange={() => undefined}
      />,
    );
    expect(tabs().map((t) => t.tabIndex)).toEqual([-1, 0]);
    expect(tabs()[0]?.getAttribute('aria-selected')).toBe('true');
  });
});
