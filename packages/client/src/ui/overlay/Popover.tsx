/**
 * Popover of «Глина і мед 2.0» (redesign line C): a small bubble next to the control that opened it (a cell's details,
 * a player's chip, a hint). Not modal: the page stays usable. It takes focus when it opens; Escape, a tap outside it and
 * its anchor, or focus leaving it call `onClose`, and Escape gives focus back to the anchor. It sits above or below the
 * anchor, whichever side has room, and never leaves the viewport. The anchor should carry `aria-expanded` and
 * `aria-controls={id}`.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { createLayer, removeLayer } from './layers.ts';
import './overlay.css';

/** Gap between the anchor and the bubble, and the least distance to the viewport edge (px). */
const GAP = 10;
const EDGE = 8;

export type PopoverSide = 'top' | 'bottom';

export interface PopoverProps {
  readonly open: boolean;
  readonly anchor: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
  /** Accessible name. */
  readonly label: string;
  /** Preferred side; flips when that side has no room. */
  readonly side?: PopoverSide;
  readonly id?: string;
  readonly children: ReactNode;
  readonly testId?: string | undefined;
}

export interface PopoverPlace {
  readonly side: PopoverSide;
  readonly top: number;
  readonly left: number;
  /** Arrow position from the bubble's left edge, so it points at the anchor's centre after clamping. */
  readonly arrow: number;
}

/** Where the bubble goes for an anchor rect, the bubble's size and the viewport; pure, so it is tested without layout. */
export function placePopover(
  anchor: { top: number; bottom: number; left: number; width: number },
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  side: PopoverSide,
): PopoverPlace {
  const roomAbove = anchor.top - GAP - EDGE;
  const roomBelow = viewport.height - anchor.bottom - GAP - EDGE;
  const fitsAbove = roomAbove >= size.height;
  const fitsBelow = roomBelow >= size.height;
  const chosen: PopoverSide =
    side === 'top'
      ? fitsAbove || (!fitsBelow && roomAbove >= roomBelow)
        ? 'top'
        : 'bottom'
      : fitsBelow || (!fitsAbove && roomBelow >= roomAbove)
        ? 'bottom'
        : 'top';
  const rawTop = chosen === 'top' ? anchor.top - GAP - size.height : anchor.bottom + GAP;
  const top = Math.min(
    Math.max(rawTop, EDGE),
    Math.max(EDGE, viewport.height - EDGE - size.height),
  );
  const centre = anchor.left + anchor.width / 2;
  const maxLeft = Math.max(EDGE, viewport.width - EDGE - size.width);
  const left = Math.min(Math.max(centre - size.width / 2, EDGE), maxLeft);
  const arrow = Math.min(Math.max(centre - left, 16), Math.max(16, size.width - 16));
  return { side: chosen, top: Math.round(top), left: Math.round(left), arrow: Math.round(arrow) };
}

export function Popover({
  open,
  anchor,
  onClose,
  label,
  side = 'top',
  id,
  children,
  testId,
}: PopoverProps) {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [place, setPlace] = useState<PopoverPlace | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    if (!open) return;
    // Stays live under a modal layer, so a popover opened inside a Modal or a sheet still works.
    const layer = createLayer('popover', true);
    setContainer(layer);
    return () => {
      removeLayer(layer);
      setContainer(null);
      setPlace(null);
    };
  }, [open]);

  const measure = useCallback(() => {
    const a = anchor.current;
    const p = panel.current;
    if (a === null || p === null) return;
    const r = a.getBoundingClientRect();
    setPlace(
      placePopover(
        { top: r.top, bottom: r.bottom, left: r.left, width: r.width },
        { width: p.offsetWidth, height: p.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
        side,
      ),
    );
  }, [anchor, side]);

  useLayoutEffect(() => {
    if (container !== null) measure();
  }, [container, measure]);

  // Focus once it is placed: a bubble still hidden for measuring cannot take focus.
  const placed = place !== null;
  useEffect(() => {
    if (placed) panel.current?.focus({ preventScroll: true });
  }, [placed]);

  useEffect(() => {
    if (container === null) return;
    const inside = (t: EventTarget | null): boolean =>
      t instanceof Node &&
      (panel.current?.contains(t) === true || anchor.current?.contains(t) === true);
    const onDown = (e: PointerEvent): void => {
      if (!inside(e.target)) close.current();
    };
    const onKey = (e: KeyboardEvent): void => {
      // Not skipped on defaultPrevented: focus inside the bubble means this Escape is the popover's.
      if (e.key !== 'Escape') return;
      if (!(document.activeElement instanceof Node) || !inside(document.activeElement)) return;
      e.preventDefault();
      // Stops a Modal or sheet underneath from closing on the same Escape.
      e.stopImmediatePropagation();
      anchor.current?.focus({ preventScroll: true });
      close.current();
    };
    const onFocus = (e: FocusEvent): void => {
      if (!inside(e.target)) close.current();
    };
    const onMove = (): void => measure();
    document.addEventListener('pointerdown', onDown, true);
    // Window capture: runs before a modal layer's and the page's own Escape listeners.
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocus);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocus);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [container, anchor, measure]);

  if (container === null) return null;
  return createPortal(
    <div
      ref={panel}
      id={id}
      className="rl-popover"
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      data-side={place?.side ?? side}
      data-testid={testId}
      style={{
        top: place?.top ?? 0,
        left: place?.left ?? 0,
        visibility: place === null ? 'hidden' : undefined,
        ['--arrow' as string]: `${place?.arrow ?? 16}px`,
      }}
    >
      {children}
    </div>,
    container,
  );
}
