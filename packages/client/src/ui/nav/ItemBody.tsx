/** Icon, label and badge of a nav item or tab, shared by TabBar, SideNav and Tabs. */
import { Badge } from '../Chip.tsx';
import type { NavItem } from './types.ts';

export function ItemBody({ item }: { item: NavItem }) {
  return (
    <>
      {item.icon !== undefined && (
        <span className="rl-nav-icon" aria-hidden="true">
          {item.icon}
        </span>
      )}
      <span className="rl-nav-label">{item.label}</span>
      {item.badge !== undefined && (
        <span className="rl-nav-badge" aria-hidden="true">
          <Badge>{item.badge}</Badge>
        </span>
      )}
      {item.badge !== undefined && item.badgeLabel !== undefined && (
        <span className="rl-nav-sr">{item.badgeLabel}</span>
      )}
    </>
  );
}
