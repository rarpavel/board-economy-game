/**
 * Bottom tab bar of the hub on a phone (redesign plan, «Навігація»; mockup «Хаб»): espresso bar, up to 5 destinations,
 * the current one raised on a honey tile. Destinations are pages, so the current one carries `aria-current="page"`
 * and every item stays in the Tab order. The owner places the bar; it pads itself for the bottom safe area.
 */
import type { NavItem } from './types.ts';
import { ItemBody } from './ItemBody.tsx';

export interface TabBarProps<T extends string> {
  /** Name of the landmark, e.g. «Розділи». */
  readonly label: string;
  readonly items: readonly NavItem<T>[];
  readonly current: T;
  readonly onSelect: (id: T) => void;
}

export function TabBar<T extends string>({ label, items, current, onSelect }: TabBarProps<T>) {
  return (
    <nav className="rl-tabbar" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="rl-tabbar-item"
          data-testid={item.testId}
          aria-current={item.id === current ? 'page' : undefined}
          disabled={item.disabled}
          onClick={() => onSelect(item.id)}
        >
          <ItemBody item={item} />
        </button>
      ))}
    </nav>
  );
}
