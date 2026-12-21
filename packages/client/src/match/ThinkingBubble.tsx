/**
 * Round 2 fix H17 (UI game feel H3): while a bot (or a bot standing in) decides on a still board, three dots breathe
 * over its token, so the pause reads on the island and not only as «думає…» in a 12 px chip. The bubble follows the
 * token through zoom and pan by reading its page point each frame while it is shown; it is decoration only.
 */
import { useEffect, useRef, type RefObject } from 'react';

export function ThinkingBubble({
  seat,
  locate,
  wrap,
}: {
  seat: number;
  /** The seat's token on the page (viewport px), or null. */
  locate: (seat: number) => { readonly x: number; readonly y: number } | null;
  /** The board column the bubble is placed in. */
  wrap: RefObject<HTMLElement | null>;
}) {
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    /** Re-audit r3 u3 L6: a still token (the usual case while a bot thinks) writes no style each frame. */
    let last = '';
    const place = (): void => {
      const node = el.current;
      const box = wrap.current?.getBoundingClientRect();
      const p = locate(seat);
      if (node !== null) {
        const next =
          p === null || box === undefined
            ? 'hidden'
            : `translate(${Math.round(p.x - box.left)}px, ${Math.round(p.y - box.top)}px)`;
        if (next !== last) {
          last = next;
          if (next === 'hidden') node.style.visibility = 'hidden';
          else {
            node.style.visibility = '';
            node.style.transform = next;
          }
        }
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [seat, locate, wrap]);
  return (
    <span ref={el} className="thinking-bubble" aria-hidden="true" data-testid="thinking-bubble">
      <span className="dots">
        <i />
        <i />
        <i />
      </span>
    </span>
  );
}
