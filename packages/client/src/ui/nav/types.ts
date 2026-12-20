/** One destination of TabBar / SideNav, or one tab of Tabs (redesign stage 2, line D). Copy comes from the catalogue. */
import type { ReactNode } from 'react';

export interface NavItem<T extends string = string> {
  readonly id: T;
  /** Visible label; it is also the accessible name. */
  readonly label: string;
  /** Icon slot (line A `Icon`, 24 grid); drawn decorative (`aria-hidden`), the label names the item. */
  readonly icon?: ReactNode;
  /** Count or mark over the icon, e.g. 2 friend requests. Hidden from screen readers: pass `badgeLabel` for them. */
  readonly badge?: number | string;
  /** Screen reader text for the badge, e.g. «2 нові запити». */
  readonly badgeLabel?: string;
  readonly disabled?: boolean;
}
