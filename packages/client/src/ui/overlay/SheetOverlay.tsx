/**
 * Sheet over the scene of «Глина і мед 2.0» (redesign line C): «Моє майно», «Обмін», «Журнал» slide up over the board
 * instead of pushing the page. A grab bar, the title (on a ribbon in the group colour for a property), an optional
 * chip and ✕; the body scrolls on its own. Modal by default (scrim, page inert, focus trapped); `modal={false}` leaves
 * the page live, so the dock under it still switches sheets. The bottom edge sits at `--rl-sheet-bottom` (the match
 * frame sets it to the dock height; 0 by default). Dragging the header down past a quarter of its height closes it.
 */
import {
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { CloseButton } from './Modal.tsx';
import { useModalLayer } from './useModalLayer.ts';
import './overlay.css';
import './sheet.css';

export type SheetGroup = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'infra';

export interface SheetOverlayProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: ReactNode;
  /** Property sheet: the header becomes a ribbon in the group colour. */
  readonly group?: SheetGroup | undefined;
  /** Small line above the title on the ribbon (the group name). */
  readonly eyebrow?: ReactNode;
  /** Right side of the header, e.g. a chip «4 об'єкти · 630». */
  readonly meta?: ReactNode;
  readonly closeLabel: string;
  /** False: no scrim, the page stays usable (the dock switches sheets). */
  readonly modal?: boolean;
  /** `tall`: up to the HUD; `auto`: as high as the content, at most `tall`. */
  readonly size?: 'auto' | 'tall';
  /** Pinned under the scrolling body (actions). */
  readonly footer?: ReactNode;
  /** `side`: a panel at the screen's right edge under its opener, without the grab bar (desktop menu). */
  readonly placement?: 'bottom' | 'side';
  readonly children?: ReactNode;
  readonly testId?: string | undefined;
}

/** How far the header must be dragged down to close, as a share of the sheet's height. */
export const DRAG_CLOSE = 0.25;

export function SheetOverlay({
  open,
  onClose,
  title,
  group,
  eyebrow,
  meta,
  closeLabel,
  modal = true,
  size = 'auto',
  footer,
  placement = 'bottom',
  children,
  testId,
}: SheetOverlayProps) {
  const { container, state, panelRef } = useModalLayer(open, 'sheet', onClose, modal);
  const titleId = useId();
  const [drag, setDrag] = useState(0);
  const start = useRef<{ y: number; id: number } | null>(null);

  const onDown = (e: ReactPointerEvent<HTMLElement>): void => {
    // The ✕ and other controls in the header keep their own clicks; a side panel is not dragged.
    if (placement === 'side') return;
    if (e.button !== 0 || (e.target as Element).closest('button') !== null) return;
    start.current = { y: e.clientY, id: e.pointerId };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: ReactPointerEvent<HTMLElement>): void => {
    if (start.current?.id !== e.pointerId) return;
    setDrag(Math.max(0, e.clientY - start.current.y));
  };
  const onUp = (e: ReactPointerEvent<HTMLElement>): void => {
    if (start.current?.id !== e.pointerId) return;
    start.current = null;
    const height = panelRef.current?.offsetHeight ?? 0;
    const close = height > 0 && drag > height * DRAG_CLOSE;
    setDrag(0);
    if (close) onClose();
  };

  /** A cancelled gesture (system swipe, lost capture) never closes the sheet. */
  const onCancel = (): void => {
    start.current = null;
    setDrag(0);
  };

  if (container === null) return null;
  const ribbon = group !== undefined;
  return createPortal(
    <div
      className={`rl-ov rl-sheet-wrap${modal ? '' : ' rl-sheet-free'}${placement === 'side' ? ' rl-sheet-side' : ''}`}
      data-state={state}
    >
      {modal && (
        <div
          className="rl-scrim"
          aria-hidden="true"
          onClick={onClose}
          data-testid={testId && `${testId}-scrim`}
        />
      )}
      <div
        ref={panelRef}
        className={`rl-sheetov ${size}${drag > 0 ? ' dragging' : ''}`}
        role="dialog"
        aria-modal={modal || undefined}
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid={testId}
        style={drag > 0 ? { transform: `translateY(${drag}px)` } : undefined}
      >
        <header
          className={`rl-sheetov-head${ribbon ? ` rib g-${group}` : ''}`}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onCancel}
        >
          {placement === 'bottom' && <i className="rl-grab" aria-hidden="true" />}
          <div className="rl-sheetov-title">
            {ribbon && eyebrow !== undefined && <small>{eyebrow}</small>}
            <h2 id={titleId}>{title}</h2>
          </div>
          {meta !== undefined && <div className="rl-sheetov-meta">{meta}</div>}
          <CloseButton label={closeLabel} onClick={onClose} />
        </header>
        <div className="rl-sheetov-body">{children}</div>
        {footer !== undefined && <footer className="rl-sheetov-foot">{footer}</footer>}
      </div>
    </div>,
    container,
  );
}
