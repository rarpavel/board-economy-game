/**
 * Top bar of a hub page (redesign plan, «Навігація»; mockups «Профіль», «Скіни», «Налаштування»): optional 44 pt back
 * button, the page title, an actions slot on the right. The back button takes an icon from the slot (line A); without
 * one it draws a chevron in CSS.
 */
import type { ReactNode } from 'react';

interface TopBarBase {
  readonly title: ReactNode;
  /** Heading level of the title; a page has one `h1`. */
  readonly level?: 1 | 2;
  /** Right side: icon buttons, a level pill. */
  readonly actions?: ReactNode;
}

/** The back button is icon-only, so it always comes with its accessible name. */
type TopBarBack =
  | { readonly onBack?: undefined; readonly backLabel?: undefined; readonly backIcon?: undefined }
  | {
      /** Shows the back button. */
      readonly onBack: () => void;
      /** Accessible name of the back button, e.g. «Назад». */
      readonly backLabel: string;
      readonly backIcon?: ReactNode;
    };

export type TopBarProps = TopBarBase & TopBarBack;

export function TopBar({ title, level = 1, onBack, backLabel, backIcon, actions }: TopBarProps) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <header className="rl-topbar">
      {onBack !== undefined && (
        <button type="button" className="rl-topbar-back" aria-label={backLabel} onClick={onBack}>
          {backIcon !== undefined ? (
            <span className="rl-nav-icon" aria-hidden="true">
              {backIcon}
            </span>
          ) : (
            <i className="rl-topbar-chevron" aria-hidden="true" />
          )}
        </button>
      )}
      <Heading className="rl-topbar-title">{title}</Heading>
      {actions !== undefined && <div className="rl-topbar-actions">{actions}</div>}
    </header>
  );
}
