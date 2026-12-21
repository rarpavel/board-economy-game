/**
 * Number stepper «−  value  +» (redesign line B; trade money, auction steps, volume). Two 44 pt cream buttons named for
 * screen readers and the value announced politely; the value is clamped to `min`–`max` and moves by integer `step`.
 * At a bound the button is `aria-disabled`, not `disabled`, so keyboard focus stays on it.
 */
import { useId } from 'react';

export interface StepperProps {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly onChange: (value: number) => void;
  /** Accessible name of the group; shown before the buttons unless `hideLabel`. */
  readonly label: string;
  readonly downLabel: string;
  readonly upLabel: string;
  /** Shown and announced value («120», «−80 ₴»). */
  readonly format?: (value: number) => string;
  readonly hideLabel?: boolean;
  readonly disabled?: boolean;
  readonly testId?: string;
  /** The value is a numeric text field as well (trade money: any amount, not only steps); typed values are clamped. */
  readonly editable?: boolean;
  /** `data-testid` of that field. */
  readonly inputTestId?: string;
  /** `data-testid` of the shown value when the stepper is not editable. */
  readonly valueTestId?: string;
}

/** `value` moved by `delta` and kept within `min`–`max`. */
export function stepTo(value: number, delta: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value + delta));
}

export function Stepper({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
  downLabel,
  upLabel,
  format = String,
  hideLabel = false,
  disabled = false,
  testId,
  editable = false,
  inputTestId,
  valueTestId,
}: StepperProps) {
  const labelId = useId();
  return (
    <div className="rl-numstep-row" role="group" aria-labelledby={labelId} data-testid={testId}>
      <span id={labelId} className={hideLabel ? 'rl-form-sr' : 'rl-form-label'}>
        {label}
      </span>
      <span className="rl-numstep">
        <button
          type="button"
          aria-label={downLabel}
          disabled={disabled}
          aria-disabled={value <= min || undefined}
          onClick={() => {
            if (value > min) onChange(stepTo(value, -step, min, max));
          }}
        >
          <span aria-hidden="true">−</span>
        </button>
        {editable && (
          // The field is not a live region: a − / + press is announced here.
          <output className="rl-form-sr" aria-live="polite">
            {format(value)}
          </output>
        )}
        {editable ? (
          <input
            type="text"
            inputMode="numeric"
            className="num"
            aria-labelledby={labelId}
            disabled={disabled}
            data-testid={inputTestId}
            value={String(value)}
            onChange={(e) => {
              const n = Number(e.target.value.replace(/\D/g, '') || '0');
              onChange(Math.min(max, Math.max(min, n)));
            }}
          />
        ) : (
          <output className="num" aria-live="polite" data-testid={valueTestId}>
            {format(value)}
          </output>
        )}
        <button
          type="button"
          aria-label={upLabel}
          disabled={disabled}
          aria-disabled={value >= max || undefined}
          onClick={() => {
            if (value < max) onChange(stepTo(value, step, min, max));
          }}
        >
          <span aria-hidden="true">+</span>
        </button>
      </span>
    </div>
  );
}
