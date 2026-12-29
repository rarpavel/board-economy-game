/**
 * An unseen native `input type="range"` over a whole chart plot (its parent, positioned): a finger, the mouse and the
 * arrow keys all move along the chart, and screen readers read `valueText`. The chart draws the chosen place itself.
 */
export interface PlotSliderProps {
  readonly value: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
  readonly label: string;
  readonly valueText: string;
  readonly testId?: string;
}

export function PlotSlider({ value, max, onChange, label, valueText, testId }: PlotSliderProps) {
  return (
    <input
      type="range"
      className="rl-plot-slider"
      data-testid={testId}
      min={0}
      max={max}
      step={1}
      value={value}
      aria-label={label}
      aria-valuetext={valueText}
      onChange={(e) => onChange(Math.round(e.currentTarget.valueAsNumber))}
    />
  );
}
