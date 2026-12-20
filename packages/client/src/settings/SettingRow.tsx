/**
 * Rows of the Settings screen (redesign S2, mock «Налаштування»): an icon, the name, and the control on the right.
 * The controls are the line B form controls; the visible name next to a control with its own hidden label is
 * `aria-hidden`, so screen readers hear the name once, from the control.
 */
import type { ReactNode } from 'react';
import { Slider, Switch } from '../ui/forms/index.ts';
import { Icon, type IconName } from '../ui/icon/index.ts';

export function SettingName({ icon, label }: { readonly icon: IconName; readonly label: string }) {
  return (
    <span className="rl-set-name">
      <Icon name={icon} size={22} />
      <span>{label}</span>
    </span>
  );
}

/** A row whose control (Segmented, Select, Slider) carries the accessible name itself, with `hideLabel`. */
export function SettingRow({
  icon,
  label,
  wide = false,
  testId,
  children,
}: {
  readonly icon: IconName;
  readonly label: string;
  /** The control takes the whole width under the name (long segment labels, sliders with «−»/«+»). */
  readonly wide?: boolean;
  readonly testId?: string;
  readonly children: ReactNode;
}) {
  return (
    <div className={wide ? 'rl-set-row rl-set-row--wide' : 'rl-set-row'} data-testid={testId}>
      <span aria-hidden="true">
        <SettingName icon={icon} label={label} />
      </span>
      <div className="rl-set-control">{children}</div>
    </div>
  );
}

/** A switch row: the whole row is the label, so the icon and the name are part of the hit area. */
export function SettingSwitch({
  icon,
  label,
  checked,
  onChange,
  disabled = false,
  testId,
  inputTestId,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly disabled?: boolean;
  readonly testId?: string;
  readonly inputTestId?: string;
}) {
  return (
    <div className="rl-set-row rl-set-row--switch" data-testid={testId}>
      <Switch
        label={<SettingName icon={icon} label={label} />}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        {...(inputTestId === undefined ? {} : { inputTestId })}
      />
    </div>
  );
}

/**
 * A slider between «−» and «+» buttons (≥44 px; #91 decision 6, issue 107 decision 1), under the name with the value
 * on the right. The value is also an `output` with `aria-live`, so a button press is read out.
 */
export function SettingSlider({
  icon,
  label,
  value,
  min,
  max,
  step,
  valueText,
  onChange,
  onStep,
  downLabel,
  upLabel,
  testId,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly valueText: (value: number) => string;
  readonly onChange: (value: number) => void;
  /** One «−» or «+» press; by default `onChange(value ∓ step)`. */
  readonly onStep?: (dir: -1 | 1) => void;
  readonly downLabel: string;
  readonly upLabel: string;
  readonly testId?: string;
}) {
  const press = (dir: -1 | 1): void => {
    if (onStep === undefined) onChange(Math.min(max, Math.max(min, value + dir * step)));
    else onStep(dir);
  };
  return (
    <div
      className="rl-set-row rl-set-row--wide"
      role="group"
      aria-label={label}
      data-testid={testId}
    >
      <span aria-hidden="true">
        <SettingName icon={icon} label={label} />
      </span>
      <output className="rl-set-value num" aria-live="polite">
        {valueText(value)}
      </output>
      <div className="rl-set-control rl-set-stepped">
        <button
          type="button"
          className="rl-set-step"
          aria-label={downLabel}
          disabled={value <= min}
          onClick={() => press(-1)}
        >
          <Icon name="minus" size={20} />
        </button>
        <Slider
          label={label}
          hideLabel
          min={min}
          max={max}
          step={step}
          value={value}
          valueText={valueText}
          onChange={onChange}
        />
        <button
          type="button"
          className="rl-set-step"
          aria-label={upLabel}
          disabled={value >= max}
          onClick={() => press(1)}
        >
          <Icon name="plus" size={20} />
        </button>
      </div>
    </div>
  );
}
