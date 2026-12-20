/**
 * Shared life cycle of a modal overlay (Modal, SheetOverlay): its own layer at the end of <body>, the rest of the page
 * inert while it is open, first focus inside and focus back to the opener on close, Escape and Tab handled by the top
 * layer only, and a short exit animation (none under reduced motion).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import {
  createLayer,
  focusFirst,
  isTopModal,
  popModal,
  pushModal,
  reducedMotion,
  removeLayer,
  trapTab,
} from './layers.ts';

/** Exit animation lengths, the same as `--dur-base` (modal) and `--dur-panel` (sheet) in overlay.css. */
export const EXIT_MS = { modal: 220, sheet: 260 } as const;

export type LayerState = 'open' | 'closing';

export interface ModalLayer {
  /** Where to portal the overlay; null while closed. */
  readonly container: HTMLElement | null;
  readonly state: LayerState;
  readonly panelRef: RefObject<HTMLDivElement | null>;
}

function restoreFocus(opener: { current: Element | null }): void {
  const back = opener.current;
  opener.current = null;
  if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
}

export function useModalLayer(
  open: boolean,
  kind: 'modal' | 'sheet',
  onDismiss: (() => void) | undefined,
): ModalLayer {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [state, setState] = useState<LayerState>('open');
  const panelRef = useRef<HTMLDivElement | null>(null);
  const opener = useRef<Element | null>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  // Open: a layer, the page inert, focus inside. Close: the page is live at once, the layer goes after the exit animation.
  useLayoutEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    const layer = container ?? createLayer(kind);
    setContainer(layer);
    setState('open');
    pushModal(layer);
    return () => {
      popModal(layer);
      setState('closing');
    };
    // `container` is read only to reuse a layer that is still animating out.
  }, [open, kind]);

  useEffect(() => {
    if (!open || container === null) return;
    const panel = panelRef.current;
    if (panel !== null && !panel.contains(document.activeElement)) focusFirst(panel);
  }, [open, container]);

  useEffect(() => {
    if (open || container === null) return;
    // After the commit: React puts focus back where it was before a commit, so a layout-phase focus would be undone.
    restoreFocus(opener);
    const done = (): void => {
      removeLayer(container);
      setContainer(null);
    };
    if (reducedMotion()) {
      done();
      return;
    }
    const id = window.setTimeout(done, EXIT_MS[kind]);
    return () => window.clearTimeout(id);
  }, [open, container, kind]);

  // Unmounted while open or closing: nothing may stay inert.
  const last = useRef<HTMLElement | null>(null);
  last.current = container;
  useEffect(
    () => () => {
      if (last.current === null) return;
      removeLayer(last.current);
      restoreFocus(opener);
    },
    [],
  );

  const onKey = useCallback(
    (event: KeyboardEvent) => {
      if (!open || container === null || !isTopModal(container) || event.defaultPrevented) return;
      const panel = panelRef.current;
      if (panel === null) return;
      if (event.key === 'Escape') {
        if (dismiss.current !== undefined) {
          event.preventDefault();
          dismiss.current();
        }
        return;
      }
      trapTab(event, panel);
    },
    [open, container],
  );

  useEffect(() => {
    if (!open || container === null) return;
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, container, onKey]);

  return { container, state, panelRef };
}
