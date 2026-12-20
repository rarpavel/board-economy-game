/**
 * Issue 103 decision 6 (UX v2 §3): from 768 px a hub screen (Налаштування, Профіль, Скіни, Друзі) opens as a 480 px
 * panel on the right over the hub. Esc closes it like «Назад», and focus goes back to the control that opened it.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';

export function HubPanel({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  // Taken while rendering: once the panel commits the hub becomes inert and the opener loses focus.
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const title = box.current?.querySelector<HTMLElement>('h1');
    if (title) {
      title.tabIndex = -1;
      title.focus();
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      close.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      // After the hub stops being inert (the same commit removes the attribute).
      if (opener !== null) requestAnimationFrame(() => opener.isConnected && opener.focus());
    };
  }, [opener]);
  return (
    <div
      ref={box}
      className="hub-panel"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      data-testid="hub-panel"
    >
      {children}
    </div>
  );
}
