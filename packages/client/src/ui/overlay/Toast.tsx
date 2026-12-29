/**
 * Toast stack of «Глина і мед 2.0» (redesign line C, plan Medium 7): short news of the match («+120 від Гліба»,
 * «Продано…») in one column at the top, under the HUD, so they never cover the decision card or the dock at the
 * bottom. At most `max` at once, the newest on top; a newer one pushes the oldest out. Each stays `duration` ms, the
 * timer waits while the pointer or focus is on it. One polite live region announces each new toast once; the stack
 * stays live under a modal. The tone is a coloured dot only: the content must say it too («+120», «−80»). The top edge is `--rl-toast-top` (the match frame sets it to the HUD's bottom).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { createLayer, removeLayer } from './layers.ts';
import './overlay.css';
import './toast.css';

export type ToastTone = 'info' | 'gain' | 'loss' | 'warn';

export interface ToastItem {
  readonly id: number;
  readonly content: ReactNode;
  readonly tone: ToastTone;
  readonly duration: number;
}

/** Same as the match screen's toast today (TOAST_MS). */
export const TOAST_DURATION = 3000;
export const TOAST_MAX = 3;

export interface ToastQueue {
  readonly toasts: readonly ToastItem[];
  /** Shows a toast; returns its id. */
  readonly push: (content: ReactNode, options?: { tone?: ToastTone; duration?: number }) => number;
  readonly dismiss: (id: number) => void;
  readonly clear: () => void;
}

/** State of a toast stack: newest first, at most `max`. */
export function useToastQueue(max = TOAST_MAX): ToastQueue {
  const [toasts, setToasts] = useState<readonly ToastItem[]>([]);
  const next = useRef(1);
  const push = useCallback<ToastQueue['push']>(
    (content, options) => {
      const id = next.current++;
      const item: ToastItem = {
        id,
        content,
        tone: options?.tone ?? 'info',
        duration: options?.duration ?? TOAST_DURATION,
      };
      setToasts((list) => [item, ...list].slice(0, max));
      return id;
    },
    [max],
  );
  const dismiss = useCallback(
    (id: number) => setToasts((list) => list.filter((t) => t.id !== id)),
    [],
  );
  const clear = useCallback(() => setToasts([]), []);
  return { toasts, push, dismiss, clear };
}

export interface ToastStackProps {
  readonly toasts: readonly ToastItem[];
  readonly onDismiss: (id: number) => void;
  /** Accessible name of the region, e.g. «Події партії». */
  readonly label: string;
  readonly testId?: string | undefined;
  /** Test id of the newest toast only, so a test reads the latest news as it did with a single toast. */
  readonly newestTestId?: string | undefined;
}

export function ToastStack({ toasts, onDismiss, label, testId, newestTestId }: ToastStackProps) {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const layer = createLayer('toast', true);
    setContainer(layer);
    return () => removeLayer(layer);
  }, []);
  if (container === null) return null;
  return createPortal(
    // З770, WCAG 1.3.1: the live region is around the list, not on it: a role on `ol` left its items without a list.
    <div role="status" aria-live="polite" aria-label={label} data-testid={testId}>
      <ol className="rl-toasts">
        {toasts.map((t, i) => (
          <ToastView
            key={t.id}
            item={t}
            onDismiss={onDismiss}
            testId={i === 0 ? newestTestId : undefined}
          />
        ))}
      </ol>
    </div>,
    container,
  );
}

function ToastView({
  item,
  onDismiss,
  testId,
}: {
  item: ToastItem;
  onDismiss: (id: number) => void;
  testId: string | undefined;
}) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const held = hover || focus;
  const left = useRef(item.duration);
  useEffect(() => {
    if (held) return;
    const started = Date.now();
    const id = window.setTimeout(() => onDismiss(item.id), left.current);
    return () => {
      window.clearTimeout(id);
      left.current = Math.max(0, left.current - (Date.now() - started));
    };
  }, [held, item.id, onDismiss]);
  return (
    <li
      className={`rl-toastx ${item.tone}`}
      data-toast={item.id}
      data-testid={testId}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(e) => {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
          setFocus(false);
      }}
    >
      {item.content}
    </li>
  );
}
