/**
 * Checkbox (redesign line B): a native checkbox, visually hidden, drawn as a 26 px box with a check. The row is the
 * label, so the hit area is ≥44 pt and Space toggles it as the platform does. The box sits before the text, the
 * switch after it: a checkbox agrees to something, a switch turns a setting on.
 */
import type { ReactNode } from 'react';

export interface CheckboxProps {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  readonly disabled?: boolean;
  readonly testId?: string;
  /** On the native input, for a test that reads or sets `checked` (the row's `testId` is on the label). */
  readonly inputTestId?: string;
}

export function Checkbox({
  checked,
  onChange,
  label,
  hint,
  disabled = false,
  testId,
  inputTestId,
}: CheckboxProps) {
  return (
    <label
      className="rl-form-row rl-form-row--lead"
      data-testid={testId}
      data-disabled={disabled || undefined}
    >
      <input
        type="checkbox"
        className="rl-form-native"
        checked={checked}
        disabled={disabled}
        data-testid={inputTestId}
        onChange={(e) => onChange(e.currentTarget.checked)}
      />
      <span className="rl-check" aria-hidden="true" />
      <span className="rl-form-text">
        <span className="rl-form-label">{label}</span>
        {hint === undefined ? null : <span className="rl-form-hint">{hint}</span>}
      </span>
    </label>
  );
}
