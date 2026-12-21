// @vitest-environment jsdom
/** Re-audit u5 L3: each tab names the panel it switches, one shared panel or one per tab. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Tabs, type NavItem } from './index.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Id = 'a' | 'b';
const ITEMS: NavItem<Id>[] = [
  { id: 'a', label: 'A' },
  { id: 'b', label: 'B' },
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

const controls = () =>
  [...host.querySelectorAll('[role="tab"]')].map((t) => t.getAttribute('aria-controls'));

it('gives every tab the one panel id', () => {
  act(() =>
    root.render(<Tabs label="L" items={ITEMS} value="a" onChange={() => {}} controls="p" />),
  );
  expect(controls()).toEqual(['p', 'p']);
});

it('gives each tab its own panel id', () => {
  act(() =>
    root.render(
      <Tabs label="L" items={ITEMS} value="a" onChange={() => {}} controls={(id) => `p-${id}`} />,
    ),
  );
  expect(controls()).toEqual(['p-a', 'p-b']);
});

it('leaves aria-controls off without a panel', () => {
  act(() => root.render(<Tabs label="L" items={ITEMS} value="a" onChange={() => {}} />));
  expect(controls()).toEqual([null, null]);
});
