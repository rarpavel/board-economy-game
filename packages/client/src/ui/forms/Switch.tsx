/**
 * Switch (redesign line B, plan «Компоненти → Форми»): a native checkbox with `role="switch"`, so Space toggles it and
 * screen readers announce «on/off» as the platform does. The whole row is the label, so the hit area is ≥44 pt even
 * though the track is 52×32. The input is visually hidden; the track draws the state and the focus ring.
 */
import type { ReactNode } from 'react';

export interface SwitchProps {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  /** Visible name of the row; it is also the accessible name. */
  readonly label: ReactNode;
  /** Secondary line under the name (for example, what the setting does). */
  readonly hint?: ReactNode;
  readonly disabled?: boolean;
  readonly testId?: string;
  /** Test id on the input itself, where a test reads `checked` (the row label carries `testId`). */
  readonly inputTestId?: string;
}

export function Switch({
  checked,
  onChange,
  label,
  hint,
  disabled = false,
  testId,
  inputTestId,
}: SwitchProps) {
  return (
    <label className="rl-form-row" data-testid={testId} data-disabled={disabled || undefined}>
      <span className="rl-form-text">
        <span className="rl-form-label">{label}</span>
        {hint === undefined ? null : <span className="rl-form-hint">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="rl-form-native"
        data-testid={inputTestId}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.currentTarget.checked)}
      />
      <span className="rl-switch" aria-hidden="true" />
    </label>
  );
}
