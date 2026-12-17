/**
 * Bottom sheet (#92 part a, Z12): the handle is a 44 pt button with `aria-expanded` and the collapsed summary row; open, three
 * tab buttons of 44 pt switch the panel. Safe area at the bottom.
 */
import { useId, type ReactNode } from 'react';

export interface SheetTab {
  readonly id: string;
  readonly label: string;
}

export interface SheetProps {
  readonly open: boolean;
  readonly onToggle: () => void;
  /** Collapsed row, e.g. «Ти 2-й, −280». */
  readonly summary: ReactNode;
  readonly handleLabel: string;
  readonly tabs: readonly SheetTab[];
  readonly tab: string;
  readonly onTab: (id: string) => void;
  readonly children?: ReactNode;
}

export function Sheet({
  open,
  onToggle,
  summary,
  handleLabel,
  tabs,
  tab,
  onTab,
  children,
}: SheetProps) {
  const panel = useId();
  return (
    <section className="rl-sheet">
      <button
        type="button"
        className="rl-handle"
        aria-expanded={open}
        aria-controls={panel}
        aria-label={handleLabel}
        onClick={onToggle}
      >
        <i aria-hidden="true" />
        <span>{summary}</span>
      </button>
      <div id={panel} hidden={!open}>
        <div className="rl-sheettabs" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={t.id === tab}
              onClick={() => onTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div role="tabpanel">{children}</div>
      </div>
    </section>
  );
}
