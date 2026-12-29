// @vitest-environment jsdom
/** A tap on an option where the focus leaves the combobox before the click, as WebKit on iPhone does. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Select } from './index.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const onChange = vi.fn();
beforeEach(() => {
  onChange.mockClear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <Select
        label="Theme"
        value="light"
        options={[
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
        onChange={onChange}
      />,
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const part = (selector: string): HTMLElement => {
  const el = host.querySelector<HTMLElement>(selector);
  if (el === null) throw new Error(`no ${selector}`);
  return el;
};
const combo = () => part('[role=combobox]');
const list = () => part('[role=listbox]');
const open = () =>
  act(() => {
    combo().focus();
    combo().click();
  });

it('chooses the option though the focus left before the click', () => {
  open();
  const dark = part('[role=option]:nth-child(2)');
  act(() => {
    dark.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
  });
  act(() => combo().blur());
  expect(list().hidden).toBe(false);
  act(() => dark.click());
  expect(onChange).toHaveBeenCalledExactlyOnceWith('dark');
  expect(list().hidden).toBe(true);
});

it('still closes when the focus leaves with no press on the list, also after an earlier press', () => {
  open();
  act(() => combo().blur());
  expect(list().hidden).toBe(true);

  open();
  const light = part('[role=option]:nth-child(1)');
  act(() => {
    light.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
    light.click();
  });
  open();
  act(() => combo().blur());
  expect(list().hidden).toBe(true);
  expect(onChange).not.toHaveBeenCalled();
});
