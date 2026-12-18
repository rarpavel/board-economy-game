/** Stepper «−  value  +» (#92 part a): 44 pt buttons named for screen readers, the value announced politely. */
export interface StepperProps {
  readonly value: string;
  readonly downLabel: string;
  readonly upLabel: string;
  readonly onDown: () => void;
  readonly onUp: () => void;
  readonly canDown?: boolean;
  readonly canUp?: boolean;
}

export function Stepper({
  value,
  downLabel,
  upLabel,
  onDown,
  onUp,
  canDown = true,
  canUp = true,
}: StepperProps) {
  return (
    <span className="rl-stepper">
      <button type="button" aria-label={downLabel} disabled={!canDown} onClick={onDown}>
        −
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label={upLabel} disabled={!canUp} onClick={onUp}>
        +
      </button>
    </span>
  );
}
