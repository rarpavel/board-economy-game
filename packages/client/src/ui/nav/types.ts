/** One destination of TabBar / SideNav, or one tab of Tabs (redesign stage 2, line D). Copy comes from the catalogue. */
import type { ReactNode } from 'react';

interface NavItemBase<T extends string> {
  readonly id: T;
  /** Visible label; it is also the accessible name. */
  readonly label: string;
  /** Icon slot (line A `Icon`, 24 grid); drawn decorative (`aria-hidden`), the label names the item. */
  readonly icon?: ReactNode;
  readonly disabled?: boolean;
  /** `data-testid` of the item's button (e2e hooks of the screens it opens). */
  readonly testId?: string;
}

/** A badge is drawn `aria-hidden`, so it always comes with its screen reader text. */
type NavBadge =
  | { readonly badge?: undefined; readonly badgeLabel?: undefined }
  | {
      /** Count or mark over the icon, e.g. 2 friend requests. */
      readonly badge: number | string;
      /** Screen reader text for the badge, e.g. «Запити в друзі: 2». */
      readonly badgeLabel: string;
    };

export type NavItem<T extends string = string> = NavItemBase<T> & NavBadge;
