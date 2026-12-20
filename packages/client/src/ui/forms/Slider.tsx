/**
 * Slider (redesign line B): a native `input type="range"` restyled to the kit look (honey fill, white knob with a lip),
 * so arrows, Page Up/Down, Home/End and screen readers work as the platform does. The input is 44 pt tall even though
 * the track is 10 px. `valueText` gives the announced and shown value («150%»); integers only.
 */
import { useId, type CSSProperties } from 'react';

export interface SliderProps {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly onChange: (value: number) => void;
  readonly label: string;
  /** Shown next to the label and announced instead of the bare number. */
  readonly valueText?: (value: number) => string;
  readonly hideLabel?: boolean;
  readonly disabled?: boolean;
  readonly testId?: string;
}

/** Share of the track filled by `value`, as a whole CSS percentage clamped to 0–100. */
export function sliderFill(value: number, min: number, max: number): string {
  if (max <= min) return '0%';
  const share = Math.min(1, Math.max(0, (value - min) / (max - min)));
  return `${Math.round(share * 100)}%`;
}

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
  valueText,
  hideLabel = false,
  disabled = false,
  testId,
}: SliderProps) {
  const id = useId();
  const text = valueText?.(value);
  const style = { '--fill': sliderFill(value, min, max) } as CSSProperties;
  return (
    <div className="rl-form-field" data-testid={testId} data-disabled={disabled || undefined}>
      <div className={hideLabel ? 'rl-form-sr' : 'rl-slider-head'}>
        <label htmlFor={id} className="rl-form-label">
          {label}
        </label>
        {/* Hidden head: the value is already the input's aria-valuetext. */}
        {text === undefined || hideLabel ? null : (
          <span className="rl-slider-value num" aria-hidden="true">
            {text}
          </span>
        )}
      </div>
      <input
        id={id}
        type="range"
        className="rl-slider"
        style={style}
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={text}
        disabled={disabled}
        onChange={(e) => onChange(Math.round(e.currentTarget.valueAsNumber))}
      />
    </div>
  );
}
