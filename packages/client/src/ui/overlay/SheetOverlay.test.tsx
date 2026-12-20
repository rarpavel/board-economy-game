// @vitest-environment jsdom
/** Line C: the sheet over the scene, modal and not, its group ribbon and drag to close. */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Modal } from './Modal.tsx';
import { SheetOverlay } from './SheetOverlay.tsx';
import { hasModal } from './layers.ts';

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

const q = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);
const escape = (): void => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
  });
};

function Harness({ modal = true, group }: { modal?: boolean; group?: 'd' }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <button type="button" data-testid="dock" onClick={() => setOpen(true)}>
        dock
      </button>
      <SheetOverlay
        open={open}
        onClose={() => setOpen(false)}
        title="Property"
        group={group}
        eyebrow="D"
        closeLabel="Close"
        modal={modal}
        testId="s"
      >
        <button type="button" data-testid="inner" onClick={() => setConfirm(true)}>
          inner
        </button>
      </SheetOverlay>
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Sure?"
        testId="m"
        actions={<button type="button">ok</button>}
      />
    </>
  );
}

function open(): void {
  const dock = q('dock') as HTMLButtonElement;
  dock.focus();
  act(() => dock.click());
}

describe('SheetOverlay', () => {
  it('modal: named dialog, page inert, focus on ✕, Escape closes and focus goes back', () => {
    act(() => root.render(<Harness />));
    open();
    const sheet = q('s');
    expect(sheet?.getAttribute('role')).toBe('dialog');
    expect(sheet?.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(sheet?.getAttribute('aria-labelledby') ?? '')?.textContent).toBe(
      'Property',
    );
    expect(host.hasAttribute('inert')).toBe(true);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Close');
    escape();
    expect(q('s')).toBeNull();
    expect(host.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(q('dock'));
  });

  it('not modal: no scrim, the dock stays live; Escape inside closes it', () => {
    act(() => root.render(<Harness modal={false} />));
    open();
    expect(q('s')?.hasAttribute('aria-modal')).toBe(false);
    expect(q('s-scrim')).toBeNull();
    expect(host.hasAttribute('inert')).toBe(false);
    expect(hasModal()).toBe(false);
    escape();
    expect(q('s')).toBeNull();
  });

  it('a modal over a free sheet: the sheet goes inert, Escape closes only the modal', () => {
    act(() => root.render(<Harness modal={false} />));
    open();
    act(() => q('inner')?.click());
    expect(q('s')?.closest('.rl-layer')?.hasAttribute('inert')).toBe(true);
    escape();
    expect(q('m')).toBeNull();
    expect(q('s')).not.toBeNull();
    expect(q('s')?.closest('.rl-layer')?.hasAttribute('inert')).toBe(false);
  });

  it('a property sheet has a ribbon in the group colour with the group name', () => {
    act(() => root.render(<Harness group="d" />));
    open();
    const head = q('s')?.querySelector('header');
    expect(head?.className).toContain('rib');
    expect(head?.className).toContain('g-d');
    expect(head?.querySelector('small')?.textContent).toBe('D');
  });

  it('dragging the header down past a quarter closes it, a short drag does not', () => {
    act(() => root.render(<Harness />));
    open();
    const sheet = q('s') as HTMLElement;
    Object.defineProperty(sheet, 'offsetHeight', { value: 400, configurable: true });
    const head = sheet.querySelector('header') as HTMLElement;
    const ptr = (type: string, y: number): void => {
      act(() => {
        const e = new MouseEvent(type, { bubbles: true, clientY: y, button: 0 });
        Object.defineProperty(e, 'pointerId', { value: 1 });
        head.dispatchEvent(e);
      });
    };
    ptr('pointerdown', 100);
    ptr('pointermove', 150);
    expect(sheet.style.transform).toBe('translateY(50px)');
    ptr('pointerup', 150);
    expect(q('s')).not.toBeNull();
    ptr('pointerdown', 100);
    ptr('pointermove', 220);
    ptr('pointerup', 220);
    expect(q('s')).toBeNull();
  });
});

describe('SheetOverlay under a modal', () => {
  it('a free sheet opened while a modal is up is inert and leaves focus in the modal', () => {
    function Both() {
      const [sheet, setSheet] = useState(false);
      return (
        <>
          <Modal
            open
            title="M"
            testId="m2"
            actions={
              <button type="button" data-testid="go" onClick={() => setSheet(true)}>
                go
              </button>
            }
          />
          <SheetOverlay
            open={sheet}
            onClose={() => setSheet(false)}
            title="S"
            closeLabel="Close"
            modal={false}
            testId="s2"
          />
        </>
      );
    }
    act(() => root.render(<Both />));
    act(() => q('go')?.click());
    expect(q('s2')?.closest('.rl-layer')?.hasAttribute('inert')).toBe(true);
    expect(q('m2')?.contains(document.activeElement)).toBe(true);
  });

  it('closing a free sheet after the player moved on keeps focus where it is', () => {
    act(() => root.render(<Harness modal={false} />));
    open();
    const other = document.createElement('button');
    document.body.appendChild(other);
    try {
      const close = q('s')?.querySelector('[aria-label="Close"]') as HTMLElement;
      close.focus();
      act(() => close.click());
      expect(q('s')).toBeNull();
      // Focus was in the sheet, so it goes back to the dock.
      expect(document.activeElement).toBe(q('dock'));
      open();
      other.focus();
      act(() => root.render(<></>));
      expect(document.activeElement).toBe(other);
    } finally {
      other.remove();
    }
  });
});
