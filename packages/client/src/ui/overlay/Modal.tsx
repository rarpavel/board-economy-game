/**
 * Modal of «Глина і мед 2.0» (redesign line C): a card in the middle of the screen over a blurred scrim, for questions
 * that stop the game (confirm «Здатися», «Вийти», kick a player) instead of the browser's confirm(). `role="dialog"`,
 * `aria-modal`, the title names it; focus stays inside, Escape and a tap on the scrim call `onClose` unless the modal
 * is `forced`. Text comes from the caller (catalogue keys), the component has none of its own.
 */
import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useModalLayer } from './useModalLayer.ts';
import './overlay.css';

export interface ModalProps {
  readonly open: boolean;
  /** Escape, the scrim and the close button. Leave out with `forced`. */
  readonly onClose?: (() => void) | undefined;
  readonly title: ReactNode;
  /** One or two lines under the title; read out with the title. */
  readonly description?: ReactNode | undefined;
  /** Label of the ✕ button in the corner; without it there is no ✕ (the actions close the modal). */
  readonly closeLabel?: string | undefined;
  /** A decision the player must take: no Escape, no scrim tap, no ✕. */
  readonly forced?: boolean;
  /** `danger`: a destructive question, the title in the danger colour. */
  readonly tone?: 'default' | 'danger';
  /** Buttons in a row at the bottom (a column on a narrow phone). */
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
  readonly testId?: string | undefined;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  closeLabel,
  forced = false,
  tone = 'default',
  actions,
  children,
  testId,
}: ModalProps) {
  const dismiss = forced ? undefined : onClose;
  const { container, state, panelRef } = useModalLayer(open, 'modal', dismiss);
  const titleId = useId();
  const descId = useId();
  if (container === null) return null;
  return createPortal(
    <div className="rl-ov rl-modal-wrap" data-state={state}>
      <div
        className="rl-scrim"
        aria-hidden="true"
        onClick={dismiss}
        data-testid={testId && `${testId}-scrim`}
      />
      <div
        ref={panelRef}
        className={`rl-modal${tone === 'danger' ? ' danger' : ''}`}
        role={tone === 'danger' ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description !== undefined ? descId : undefined}
        tabIndex={-1}
        data-testid={testId}
      >
        <header className="rl-modal-head">
          <h2 id={titleId}>{title}</h2>
          {dismiss !== undefined && closeLabel !== undefined && (
            <CloseButton label={closeLabel} onClick={dismiss} />
          )}
        </header>
        {description !== undefined && (
          <p id={descId} className="rl-modal-desc">
            {description}
          </p>
        )}
        {children}
        {actions !== undefined && <div className="rl-modal-actions">{actions}</div>}
      </div>
    </div>,
    container,
  );
}

export interface ConfirmModalProps {
  readonly open: boolean;
  readonly title: ReactNode;
  readonly description?: ReactNode | undefined;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly onConfirm: () => void;
  /** Cancel button, Escape and the scrim. */
  readonly onCancel: () => void;
  /** «Здатися», «Вийти», kick: danger tone, and focus starts on «Скасувати» so Enter never destroys by accident. */
  readonly danger?: boolean;
  /** The confirm request is in flight: the button stays focusable and says so. */
  readonly busy?: boolean;
  readonly testId?: string | undefined;
}

/** Yes/no question in place of `window.confirm()`. */
export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  danger = false,
  busy = false,
  testId,
}: ConfirmModalProps) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      description={description}
      tone={danger ? 'danger' : 'default'}
      testId={testId}
      actions={
        <>
          <button
            type="button"
            className="rl-btn2"
            onClick={onCancel}
            data-autofocus={danger ? '' : undefined}
            data-testid={testId && `${testId}-cancel`}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? 'rl-btn2 rl-ov-danger' : 'rl-cta rl-ov-confirm'}
            onClick={busy ? undefined : onConfirm}
            aria-busy={busy || undefined}
            aria-disabled={busy || undefined}
            data-autofocus={danger ? undefined : ''}
            data-testid={testId && `${testId}-confirm`}
          >
            {confirmLabel}
          </button>
        </>
      }
    />
  );
}

/** 44 pt ✕ in an overlay's corner; the cross is drawn in CSS, the name comes from `label`. */
export function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="rl-ov-close" aria-label={label} onClick={onClick}>
      <i aria-hidden="true" />
    </button>
  );
}
