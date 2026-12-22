/**
 * Inline sheet (#92 part a, Z12): a panel in the page's flow, not a modal (that is overlay/SheetOverlay; re-audit r3 u5 M5
 * renamed this one so the two are not confused). the handle is a 44 pt button with `aria-expanded` and the collapsed summary row; open, three
 * tab buttons of 44 pt switch the panel, arrow keys move between them (issue 105). Safe area at the bottom.
 */
import { useId, type ReactNode } from 'react';
import { onTablistKey, tabIndexOf } from './tablist.ts';

export interface InlineSheetTab {
  readonly id: string;
  readonly label: string;
}

export interface InlineSheetProps {
  readonly open: boolean;
  readonly onToggle: () => void;
  /** Collapsed row, e.g. «Ти 2-й, −280». */
  readonly summary: ReactNode;
  readonly handleLabel: string;
  readonly tabs: readonly InlineSheetTab[];
  readonly tab: string;
  readonly onTab: (id: string) => void;
  readonly children?: ReactNode;
}

export function InlineSheet({
  open,
  onToggle,
  summary,
  handleLabel,
  tabs,
  tab,
  onTab,
  children,
}: InlineSheetProps) {
  const panel = useId();
  return (
    <section className="rl-sheet">
      <button
        type="button"
        className="rl-handle"
        aria-expanded={open}
        aria-controls={panel}
        // Visible summary first, so the accessible name contains what is shown (WCAG 2.5.3).
        aria-label={typeof summary === 'string' ? `${summary} · ${handleLabel}` : handleLabel}
        onClick={onToggle}
      >
        <i aria-hidden="true" />
        <span>{summary}</span>
      </button>
      <div id={panel} hidden={!open}>
        {tabs.length > 0 && (
          <div
            className="rl-sheettabs"
            role="tablist"
            aria-label={handleLabel}
            onKeyDown={onTablistKey(
              tabs.map((t) => t.id),
              tab,
              onTab,
            )}
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                id={`${panel}-${t.id}`}
                type="button"
                role="tab"
                aria-selected={t.id === tab}
                aria-controls={`${panel}-panel`}
                tabIndex={tabIndexOf(t.id === tab)}
                onClick={() => onTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
        <div
          id={`${panel}-panel`}
          role={tabs.length > 0 ? 'tabpanel' : undefined}
          aria-labelledby={tabs.length > 0 ? `${panel}-${tab}` : undefined}
        >
          {children}
        </div>
      </div>
    </section>
  );
}
