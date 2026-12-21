/**
 * Issue 103 decision 6 (UX v2 §3): from 768 px a hub screen (Налаштування, Профіль, Скіни, Друзі) opens as a 480 px
 * panel on the right over the hub. Esc stays with the screen (it closes like «Назад» and knows when not to, e.g. mid
 * purchase); on close focus goes back to the control that opened it. Not modal (round 2 re-audit H8): the rail or the
 * tab bar stays live beside it, so another destination is one tap away; the hub's own content is inert behind it.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';

export function HubPanel({ label, children }: { label: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  // Taken while rendering: once the panel commits the hub becomes inert and the opener loses focus.
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  useEffect(() => {
    const title = box.current?.querySelector<HTMLElement>('h1');
    if (title) {
      title.tabIndex = -1;
      title.focus();
    }
    return () => {
      // After the hub stops being inert (the same commit removes the attribute). Only when focus went down with the
      // panel (Esc, «Назад»): a rail or bar tap that swapped or closed the panel keeps its own focus.
      if (opener !== null)
        requestAnimationFrame(() => {
          const now = document.activeElement;
          if (now !== null && now !== document.body && now.isConnected) return;
          if (opener.isConnected) opener.focus();
        });
    };
  }, [opener]);
  return (
    <div ref={box} className="hub-panel" role="dialog" aria-label={label} data-testid="hub-panel">
      {children}
    </div>
  );
}
