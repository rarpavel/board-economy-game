// @vitest-environment jsdom
/** Line B part 2: Slider (native range), Stepper (clamped integers), Select (WAI-ARIA select-only combobox). */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Select, Slider, sliderFill, Stepper, stepTo, typeaheadIndex } from './index.ts';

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

const render = (node: React.ReactNode): void => act(() => root.render(node));
const click = (el: Element | null | undefined): void =>
  act(() => (el as HTMLElement | null)?.click());
const key = (el: Element | null, k: string, init: KeyboardEventInit = {}): void =>
  act(() => {
    el?.dispatchEvent(
      new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }),
    );
  });

describe('Slider', () => {
  it('fills the track by the value share, clamped', () => {
    expect(sliderFill(150, 100, 200)).toBe('50%');
    expect(sliderFill(100, 100, 200)).toBe('0%');
    expect(sliderFill(250, 100, 200)).toBe('100%');
    expect(sliderFill(1, 0, 3)).toBe('33%');
    expect(sliderFill(5, 5, 5)).toBe('0%');
  });

  it('is a labelled native range that announces the value text and reports integers', () => {
    const onChange = vi.fn();
    render(
      <Slider
        label="Text size"
        value={150}
        min={100}
        max={200}
        step={10}
        onChange={onChange}
        valueText={(v) => `${v}%`}
      />,
    );
    const input = host.querySelector<HTMLInputElement>('input[type="range"]');
    expect(input?.labels?.[0]?.textContent).toBe('Text size');
    expect(input?.getAttribute('aria-valuetext')).toBe('150%');
    expect(input?.style.getPropertyValue('--fill')).toBe('50%');
    expect(host.querySelector('.rl-slider-value')?.textContent).toBe('150%');
    act(() => {
      if (input === null) return;
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      set?.call(input, '170');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith(170);
  });

  it('is inert when disabled', () => {
    render(<Slider label="A" value={1} min={0} max={2} onChange={() => undefined} disabled />);
    expect(host.querySelector('input')?.disabled).toBe(true);
  });
});

describe('Stepper', () => {
  it('moves by step within min and max', () => {
    expect(stepTo(90, 10, 0, 100)).toBe(100);
    expect(stepTo(95, 10, 0, 100)).toBe(100);
    expect(stepTo(5, -10, 0, 100)).toBe(0);
  });

  function Harness({ start = 50 }: { start?: number }) {
    const [v, setV] = useState(start);
    return (
      <Stepper
        label="Music"
        value={v}
        min={0}
        max={100}
        step={50}
        onChange={setV}
        format={(n) => `${n}%`}
        downLabel="Music quieter"
        upLabel="Music louder"
      />
    );
  }

  it('is a named group of two named buttons and a polite value', () => {
    render(<Harness />);
    const group = host.querySelector('[role="group"]');
    expect(document.getElementById(group?.getAttribute('aria-labelledby') ?? '')?.textContent).toBe(
      'Music',
    );
    const [down, up] = host.querySelectorAll('button');
    expect(down?.getAttribute('aria-label')).toBe('Music quieter');
    expect(up?.getAttribute('aria-label')).toBe('Music louder');
    expect(host.querySelector('output')?.getAttribute('aria-live')).toBe('polite');
    expect(host.querySelector('output')?.textContent).toBe('50%');
  });

  it('disables the button at each bound', () => {
    render(<Harness />);
    const [down, up] = host.querySelectorAll('button');
    click(up);
    expect(host.querySelector('output')?.textContent).toBe('100%');
    expect(up?.getAttribute('aria-disabled')).toBe('true');
    expect(up?.disabled).toBe(false);
    click(up);
    expect(host.querySelector('output')?.textContent).toBe('100%');
    click(down);
    click(down);
    expect(host.querySelector('output')?.textContent).toBe('0%');
    expect(down?.getAttribute('aria-disabled')).toBe('true');
    expect(up?.hasAttribute('aria-disabled')).toBe(false);
  });
});

describe('Stepper, editable', () => {
  function Typed() {
    const [v, setV] = useState(30);
    return (
      <Stepper
        label="Cash"
        value={v}
        min={0}
        max={500}
        step={10}
        onChange={setV}
        downLabel="Less"
        upLabel="More"
        editable
        inputTestId="cash"
      />
    );
  }

  it('takes a typed amount, clamped and digits only, and is named by the label', () => {
    render(<Typed />);
    const input = host.querySelector<HTMLInputElement>('[data-testid="cash"]');
    expect(document.getElementById(input?.getAttribute('aria-labelledby') ?? '')?.textContent).toBe(
      'Cash',
    );
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    const type = (value: string): void =>
      act(() => {
        setter?.call(input, value);
        input?.dispatchEvent(new Event('input', { bubbles: true }));
      });
    type('183');
    expect(input?.value).toBe('183');
    type('9000');
    expect(input?.value).toBe('500');
    type('1a2');
    expect(input?.value).toBe('12');
    const [, up] = host.querySelectorAll('button');
    click(up);
    expect(input?.value).toBe('22');
  });
});

describe('typeaheadIndex', () => {
  const labels = ['Auto', 'Easy', 'Expert', 'Medium'];
  it('finds the next label with the prefix, wrapping, and keeps the match for a longer query', () => {
    expect(typeaheadIndex(labels, 'e', 0)).toBe(1);
    expect(typeaheadIndex(labels, 'e', 1)).toBe(2);
    expect(typeaheadIndex(labels, 'e', 2)).toBe(1);
    expect(typeaheadIndex(labels, 'ex', 1)).toBe(2);
    expect(typeaheadIndex(labels, 'ea', 1)).toBe(1);
    expect(typeaheadIndex(labels, 'z', 0)).toBeNull();
    expect(typeaheadIndex(['Легкий', 'Середній'], 'с', 0, 'uk')).toBe(1);
  });
});

describe('Select', () => {
  const OPTIONS = [
    { value: 'auto', label: 'Auto' },
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' },
  ] as const;
  type V = (typeof OPTIONS)[number]['value'];
  const onChangeSpy = vi.fn();

  function Harness({ disabled = false }: { disabled?: boolean }) {
    const [v, setV] = useState<V>('easy');
    return (
      <>
        <Select
          label="Bots"
          value={v}
          options={OPTIONS}
          disabled={disabled}
          onChange={(n) => {
            onChangeSpy(n);
            setV(n);
          }}
        />
        <button type="button" data-testid="outside">
          x
        </button>
      </>
    );
  }

  beforeEach(() => onChangeSpy.mockClear());
  const combo = (): HTMLElement | null => host.querySelector('[role="combobox"]');
  const list = (): HTMLElement | null => host.querySelector('[role="listbox"]');
  const activeLabel = (): string | null | undefined =>
    document.getElementById(combo()?.getAttribute('aria-activedescendant') ?? '')?.textContent;

  it('is a combobox named by its label and value, controlling a hidden listbox', () => {
    render(<Harness />);
    const c = combo();
    expect(c?.getAttribute('tabindex')).toBe('0');
    const names = (c?.getAttribute('aria-labelledby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent);
    expect(names).toEqual(['Bots', 'Easy']);
    expect(c?.getAttribute('aria-haspopup')).toBe('listbox');
    expect(c?.getAttribute('aria-expanded')).toBe('false');
    expect(c?.getAttribute('aria-controls')).toBe(list()?.id);
    expect(list()?.hidden).toBe(true);
    expect(
      [...host.querySelectorAll('[role="option"]')].map((o) => o.getAttribute('aria-selected')),
    ).toEqual(['false', 'true', 'false', 'false']);
  });

  it('opens on ArrowDown at the chosen option, moves without wrapping, Enter chooses and closes', () => {
    render(<Harness />);
    key(combo(), 'ArrowDown');
    expect(combo()?.getAttribute('aria-expanded')).toBe('true');
    expect(list()?.hidden).toBe(false);
    expect(activeLabel()).toBe('Easy');
    key(combo(), 'ArrowDown');
    key(combo(), 'ArrowDown');
    key(combo(), 'ArrowDown');
    expect(activeLabel()).toBe('Hard');
    key(combo(), 'Home');
    expect(activeLabel()).toBe('Auto');
    key(combo(), 'ArrowUp');
    expect(activeLabel()).toBe('Auto');
    key(combo(), 'End');
    key(combo(), 'ArrowUp');
    key(combo(), 'Enter');
    expect(onChangeSpy).toHaveBeenCalledWith('medium');
    expect(combo()?.getAttribute('aria-expanded')).toBe('false');
    expect(combo()?.hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('Escape closes without a change; Space opens; Tab chooses the active option', () => {
    render(<Harness />);
    key(combo(), ' ');
    key(combo(), 'ArrowDown');
    key(combo(), 'Escape');
    expect(combo()?.getAttribute('aria-expanded')).toBe('false');
    expect(onChangeSpy).not.toHaveBeenCalled();
    key(combo(), 'End');
    expect(activeLabel()).toBe('Hard');
    key(combo(), 'Tab');
    expect(onChangeSpy).toHaveBeenCalledWith('hard');
    expect(combo()?.getAttribute('aria-expanded')).toBe('false');
  });

  it('typing a letter opens on the matching option and a repeat cycles', () => {
    render(<Harness />);
    key(combo(), 'h');
    expect(activeLabel()).toBe('Hard');
    key(combo(), 'Escape');
    key(combo(), 'm');
    expect(activeLabel()).toBe('Medium');
  });

  it('a tap toggles the list, a tap on an option chooses it, a tap outside closes', () => {
    render(<Harness />);
    click(combo());
    expect(list()?.hidden).toBe(false);
    click(host.querySelectorAll('[role="option"]')[3]);
    expect(onChangeSpy).toHaveBeenCalledWith('hard');
    expect(list()?.hidden).toBe(true);
    expect(host.querySelector('[role="combobox"] span')?.textContent).toBe('Hard');
    click(combo());
    act(() => {
      host
        .querySelector('[data-testid="outside"]')
        ?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(list()?.hidden).toBe(true);
    click(combo());
    click(combo());
    expect(list()?.hidden).toBe(true);
  });

  it('Esc on the open list does not reach window listeners; on the closed field it does', () => {
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    try {
      render(<Harness />);
      key(combo(), 'ArrowDown');
      key(combo(), 'Escape');
      expect(onWindowKey).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }));
      key(combo(), 'Escape');
      expect(onWindowKey).toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }));
    } finally {
      window.removeEventListener('keydown', onWindowKey);
    }
  });

  it('a value outside the options shows nothing chosen; no options never opens', () => {
    render(
      <Select label="Bots" value="zzz" options={OPTIONS as never} onChange={() => undefined} />,
    );
    expect(host.querySelectorAll('[aria-selected="true"]').length).toBe(0);
    expect(host.querySelector('[role="combobox"] span')?.textContent).toBe('');
    render(<Select label="Bots" value="a" options={[]} onChange={() => undefined} />);
    key(combo(), 'End');
    expect(combo()?.getAttribute('aria-expanded')).toBe('false');
  });

  it('choosing the current value does not report a change', () => {
    render(<Harness />);
    key(combo(), 'Enter');
    key(combo(), 'Enter');
    expect(onChangeSpy).not.toHaveBeenCalled();
  });

  it('is out of the Tab order and inert when disabled', () => {
    render(<Harness disabled />);
    expect(combo()?.getAttribute('tabindex')).toBe('-1');
    expect(combo()?.getAttribute('aria-disabled')).toBe('true');
    click(combo());
    key(combo(), 'ArrowDown');
    expect(list()?.hidden).toBe(true);
  });
});
