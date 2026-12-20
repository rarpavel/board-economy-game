/**
 * Segmented control (redesign line B): one choice out of 2–4 short options. Native radios in a `radiogroup`, so the
 * arrow keys move and select, only the checked segment is in the Tab order, and screen readers say «2 of 3» as the
 * platform does. `tone="hud"` is the dark variant for the espresso HUD.
 */
import { useId } from 'react';

export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
}

export interface SegmentedProps<T extends string> {
  readonly value: T;
  readonly options: readonly SegmentedOption<T>[];
  readonly onChange: (value: T) => void;
  /** Accessible name of the group; shown above the segments unless `hideLabel`. */
  readonly label: string;
  readonly hideLabel?: boolean;
  readonly tone?: 'light' | 'hud';
  readonly disabled?: boolean;
  readonly testId?: string;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  hideLabel = false,
  tone = 'light',
  disabled = false,
  testId,
}: SegmentedProps<T>) {
  const name = useId();
  const labelId = `${name}-label`;
  return (
    <div className="rl-form-field" data-testid={testId}>
      <span id={labelId} className={hideLabel ? 'rl-form-sr' : 'rl-form-label'}>
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-disabled={disabled || undefined}
        className={tone === 'hud' ? 'rl-seg rl-seg--hud' : 'rl-seg'}
      >
        {options.map((o) => (
          <label key={o.value} className={o.value === value ? 'rl-seg-item on' : 'rl-seg-item'}>
            <input
              type="radio"
              className="rl-form-native"
              name={name}
              value={o.value}
              checked={o.value === value}
              disabled={disabled}
              onChange={() => onChange(o.value)}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
