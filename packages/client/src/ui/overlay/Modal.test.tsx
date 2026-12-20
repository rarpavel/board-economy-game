// @vitest-environment jsdom
/** Line C: Modal and ConfirmModal trap focus, make the page inert, close on Escape and the scrim, give focus back. */
import { act, StrictMode, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmModal, Modal } from './Modal.tsx';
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

const key = (k: string, shiftKey = false): void => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true }),
    );
  });
};

function Harness({ forced = false, onClose }: { forced?: boolean; onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" data-testid="opener" onClick={() => setOpen(true)}>
        open
      </button>
      <Modal
        open={open}
        forced={forced}
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
        title="Title"
        description="Body"
        closeLabel="Close"
        testId="m"
        actions={
          <>
            <button type="button" data-testid="a">
              a
            </button>
            <button type="button" data-testid="b" onClick={() => setOpen(false)}>
              b
            </button>
          </>
        }
      />
    </>
  );
}

const q = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);

function openFromButton(): void {
  const opener = q('opener') as HTMLButtonElement;
  opener.focus();
  act(() => opener.click());
}

describe('Modal', () => {
  it('opens as a named modal dialog outside the app root, focus inside, page inert', () => {
    act(() => root.render(<Harness />));
    expect(q('m')).toBeNull();
    openFromButton();
    const dialog = q('m');
    expect(dialog?.getAttribute('role')).toBe('dialog');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(
      document.getElementById(dialog?.getAttribute('aria-labelledby') ?? '')?.textContent,
    ).toBe('Title');
    expect(
      document.getElementById(dialog?.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe('Body');
    expect(host.contains(dialog)).toBe(false);
    expect(host.hasAttribute('inert')).toBe(true);
    expect(dialog?.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Close');
    expect(document.documentElement.style.overflow).toBe('hidden');
  });

  it('Tab and Shift+Tab wrap inside the dialog', () => {
    act(() => root.render(<Harness />));
    openFromButton();
    (q('b') as HTMLElement).focus();
    key('Tab');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Close');
    key('Tab', true);
    expect(document.activeElement).toBe(q('b'));
  });

  it('Escape and the scrim close it; focus goes back to the opener and nothing stays inert', () => {
    const onClose = vi.fn();
    act(() => root.render(<Harness onClose={onClose} />));
    openFromButton();
    key('Escape');
    expect(onClose).toHaveBeenCalledOnce();
    expect(q('m')).toBeNull();
    expect(document.activeElement).toBe(q('opener'));
    expect(host.hasAttribute('inert')).toBe(false);
    expect(hasModal()).toBe(false);
    expect(document.documentElement.style.overflow).toBe('');
    openFromButton();
    act(() => q('m-scrim')?.click());
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('a forced modal ignores Escape and the scrim and has no ✕', () => {
    const onClose = vi.fn();
    act(() => root.render(<Harness forced onClose={onClose} />));
    openFromButton();
    expect(document.querySelector('[aria-label="Close"]')).toBeNull();
    key('Escape');
    act(() => q('m-scrim')?.click());
    expect(onClose).not.toHaveBeenCalled();
    expect(q('m')).not.toBeNull();
    act(() => q('b')?.click());
    expect(q('m')).toBeNull();
  });

  it('keeps the layer for the exit animation, then removes it', () => {
    vi.useFakeTimers();
    try {
      document.documentElement.dataset['motion'] = 'full';
      act(() => root.render(<Harness />));
      openFromButton();
      key('Escape');
      expect(q('m')?.closest('[data-state]')?.getAttribute('data-state')).toBe('closing');
      expect(host.hasAttribute('inert')).toBe(false);
      act(() => vi.advanceTimersByTime(220));
      expect(q('m')).toBeNull();
      expect(document.querySelector('.rl-layer')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('two modals: Escape closes only the top one, the lower one gets the page back after', () => {
    function Two() {
      const [a, setA] = useState(true);
      const [b, setB] = useState(true);
      return (
        <>
          <Modal
            open={a}
            onClose={() => setA(false)}
            title="A"
            testId="ma"
            actions={<button type="button">x</button>}
          />
          <Modal
            open={b}
            onClose={() => setB(false)}
            title="B"
            testId="mb"
            actions={<button type="button">y</button>}
          />
        </>
      );
    }
    act(() => root.render(<Two />));
    const layerA = q('ma')?.closest('.rl-layer');
    expect(layerA?.hasAttribute('inert')).toBe(true);
    key('Escape');
    expect(q('mb')).toBeNull();
    expect(q('ma')).not.toBeNull();
    expect(layerA?.hasAttribute('inert')).toBe(false);
    key('Escape');
    expect(q('ma')).toBeNull();
    expect(hasModal()).toBe(false);
  });

  it('StrictMode: one layer while open, none after close or unmount', () => {
    function Shown({ open }: { open: boolean }) {
      return (
        <StrictMode>
          <Modal open={open} title="T" testId="s" actions={<button type="button">x</button>} />
        </StrictMode>
      );
    }
    act(() => root.render(<Shown open />));
    expect(document.querySelectorAll('.rl-layer')).toHaveLength(1);
    act(() => root.render(<Shown open={false} />));
    expect(document.querySelectorAll('.rl-layer')).toHaveLength(0);
    act(() => root.render(<Shown open />));
    act(() => root.render(<></>));
    expect(document.querySelectorAll('.rl-layer')).toHaveLength(0);
    expect(hasModal()).toBe(false);
  });

  it('a forced modal still swallows Escape, so the page under it never sees it', () => {
    const page = vi.fn((e: KeyboardEvent) => e.defaultPrevented);
    window.addEventListener('keydown', page);
    try {
      act(() => root.render(<Harness forced />));
      openFromButton();
      key('Escape');
      expect(page).toHaveReturnedWith(true);
    } finally {
      window.removeEventListener('keydown', page);
    }
  });

  it('unmounted while open leaves nothing behind', () => {
    act(() => root.render(<Harness />));
    openFromButton();
    act(() => root.render(<></>));
    expect(document.querySelector('.rl-layer')).toBeNull();
    expect(host.hasAttribute('inert')).toBe(false);
    expect(hasModal()).toBe(false);
  });
});

describe('ConfirmModal', () => {
  function Confirm({ danger, onConfirm }: { danger: boolean; onConfirm: () => void }) {
    const [open, setOpen] = useState(true);
    return (
      <ConfirmModal
        open={open}
        danger={danger}
        title="Surrender?"
        confirmLabel="Yes"
        cancelLabel="No"
        onConfirm={() => {
          onConfirm();
          setOpen(false);
        }}
        onCancel={() => setOpen(false)}
        testId="c"
      />
    );
  }

  it('danger: an alert dialog with focus on cancel, so Enter never destroys by accident', () => {
    const onConfirm = vi.fn();
    act(() => root.render(<Confirm danger onConfirm={onConfirm} />));
    expect(q('c')?.getAttribute('role')).toBe('alertdialog');
    expect(document.activeElement).toBe(q('c-cancel'));
    act(() => q('c-cancel')?.click());
    expect(onConfirm).not.toHaveBeenCalled();
    expect(q('c')).toBeNull();
  });

  it('not danger: focus on confirm, which calls onConfirm', () => {
    const onConfirm = vi.fn();
    act(() => root.render(<Confirm danger={false} onConfirm={onConfirm} />));
    expect(document.activeElement).toBe(q('c-confirm'));
    act(() => q('c-confirm')?.click());
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});
