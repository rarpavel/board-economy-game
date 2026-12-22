/**
 * Left navigation rail of the desktop hub (redesign plan, «Навігація»; mockup «Desktop хаб»): espresso rail with an
 * optional brand mark on top, destinations as 76×68 tiles (the current one honey), an optional footer (settings).
 * Same semantics as TabBar: a `nav` landmark, `aria-current="page"` on the current destination.
 */
import type { ReactNode } from 'react';
import type { NavItem } from './types.ts';
import { ItemBody } from './ItemBody.tsx';

export interface SideNavProps<T extends string> {
  readonly label: string;
  readonly items: readonly NavItem<T>[];
  /** `null`: no destination is current (e.g. the footer's page is open). */
  readonly current: T | null;
  readonly onSelect: (id: T) => void;
  /** Top slot, e.g. the game mark. */
  readonly brand?: ReactNode;
  /** Bottom slot, e.g. a settings button. */
  readonly footer?: ReactNode;
}

export function SideNav<T extends string>({
  label,
  items,
  current,
  onSelect,
  brand,
  footer,
}: SideNavProps<T>) {
  return (
    <nav className="rl-sidenav" aria-label={label}>
      {brand !== undefined && <div className="rl-sidenav-brand">{brand}</div>}
      <div className="rl-sidenav-items">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className="rl-sidenav-item"
            data-testid={item.testId}
            aria-current={item.id === current ? 'page' : undefined}
            disabled={item.disabled}
            onClick={() => onSelect(item.id)}
          >
            <ItemBody item={item} />
          </button>
        ))}
      </div>
      {footer !== undefined && <div className="rl-sidenav-footer">{footer}</div>}
    </nav>
  );
}
