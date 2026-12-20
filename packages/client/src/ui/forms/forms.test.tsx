// @vitest-environment jsdom
/** Line B form controls: native semantics (switch, checkbox, radiogroup), the label is the hit area, disabled is inert. */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Checkbox, Segmented, Switch } from './index.ts';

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
const click = (el: Element | null): void => act(() => (el as HTMLElement | null)?.click());

describe('Switch', () => {
  function Harness({ disabled = false }: { disabled?: boolean }) {
    const [on, setOn] = useState(false);
    return (
      <Switch
        label="Sound"
        hint="All sounds"
        checked={on}
        onChange={setOn}
        disabled={disabled}
        testId="sw"
      />
    );
  }

  it('is a named switch that the whole row toggles', () => {
    render(<Harness />);
    const input = host.querySelector<HTMLInputElement>('[role="switch"]');
    expect(input?.type).toBe('checkbox');
    expect(input?.labels?.[0]?.textContent).toBe('SoundAll sounds');
    expect(input?.checked).toBe(false);
    click(host.querySelector('[data-testid="sw"] .rl-form-label'));
    expect(input?.checked).toBe(true);
    click(host.querySelector('[data-testid="sw"] .rl-switch'));
    expect(input?.checked).toBe(false);
  });

  it('reports the new state and ignores taps when disabled', () => {
    const onChange = vi.fn();
    render(<Switch label="A" checked={false} onChange={onChange} />);
    click(host.querySelector('label'));
    expect(onChange).toHaveBeenCalledWith(true);
    onChange.mockClear();
    render(<Switch label="A" checked={false} onChange={onChange} disabled />);
    click(host.querySelector('label'));
    expect(onChange).not.toHaveBeenCalled();
    expect(host.querySelector('input')?.disabled).toBe(true);
  });

  it('draws the track only for sighted users', () => {
    render(<Harness />);
    expect(host.querySelector('.rl-switch')?.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('Checkbox', () => {
  it('is a native checkbox named by its row, toggled from anywhere on it', () => {
    function Harness() {
      const [on, setOn] = useState(false);
      return <Checkbox label="Hints" checked={on} onChange={setOn} />;
    }
    render(<Harness />);
    const input = host.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(input?.getAttribute('role')).toBeNull();
    expect(input?.labels?.[0]?.textContent).toBe('Hints');
    click(host.querySelector('.rl-form-label'));
    expect(input?.checked).toBe(true);
  });

  it('ignores taps when disabled', () => {
    const onChange = vi.fn();
    render(<Checkbox label="A" checked onChange={onChange} disabled />);
    click(host.querySelector('label'));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('Segmented', () => {
  const OPTIONS = [
    { value: 'a', label: 'One' },
    { value: 'b', label: 'Two' },
    { value: 'c', label: 'Three' },
  ] as const;

  function Harness({ disabled = false }: { disabled?: boolean }) {
    const [v, setV] = useState<'a' | 'b' | 'c'>('a');
    return (
      <Segmented label="Motion" value={v} onChange={setV} options={OPTIONS} disabled={disabled} />
    );
  }

  it('is a labelled radiogroup of native radios sharing one name', () => {
    render(<Harness />);
    const group = host.querySelector('[role="radiogroup"]');
    const labelId = group?.getAttribute('aria-labelledby') ?? '';
    expect(document.getElementById(labelId)?.textContent).toBe('Motion');
    const radios = [...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(radios.map((r) => r.labels?.[0]?.textContent)).toEqual(['One', 'Two', 'Three']);
    expect(new Set(radios.map((r) => r.name)).size).toBe(1);
    expect(radios.map((r) => r.checked)).toEqual([true, false, false]);
  });

  it('selects the tapped segment and marks it on', () => {
    render(<Harness />);
    const items = host.querySelectorAll('.rl-seg-item');
    click(items[2] ?? null);
    const radios = [...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(radios.map((r) => r.checked)).toEqual([false, false, true]);
    expect([...items].map((i) => i.classList.contains('on'))).toEqual([false, false, true]);
  });

  it('two groups on one page do not share radios', () => {
    render(
      <>
        <Harness />
        <Harness />
      </>,
    );
    const names = new Set(
      [...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((r) => r.name),
    );
    expect(names.size).toBe(2);
  });

  it('can hide its label visually but keeps it as the name; disabled is inert', () => {
    const onChange = vi.fn();
    render(
      <Segmented label="Tone" hideLabel value="a" onChange={onChange} options={OPTIONS} disabled />,
    );
    const group = host.querySelector('[role="radiogroup"]');
    expect(group?.getAttribute('aria-disabled')).toBe('true');
    expect(document.getElementById(group?.getAttribute('aria-labelledby') ?? '')?.className).toBe(
      'rl-form-sr',
    );
    click(host.querySelectorAll('.rl-seg-item')[1] ?? null);
    expect(onChange).not.toHaveBeenCalled();
  });
});
