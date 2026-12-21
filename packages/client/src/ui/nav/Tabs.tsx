/**
 * Segmented tabs (redesign plan, «Навігація»; mockups: desktop right panel «Хід / Моє майно / Обмін», Скіни «Поле /
 * Фішки / Кубики», tablet «Майно / Обмін / Журнал»): a `tablist` on a light (`surface`) or dark (`hud`) track, the
 * selected tab honey. Keyboard per WAI-ARIA tabs (issue 105): only the selected tab is in the Tab order, arrows and
 * Home/End move and select at once. Tab `i` gets the DOM id `tabId(idPrefix, i)` so a panel can be labelled by it.
 */
import { useId } from 'react';
import { onTablistKey, tabIndexOf } from '../tablist.ts';
import type { NavItem } from './types.ts';
import { ItemBody } from './ItemBody.tsx';

export interface TabsProps<T extends string> {
  /** Name of the tablist. */
  readonly label: string;
  readonly items: readonly NavItem<T>[];
  readonly value: T;
  readonly onChange: (id: T) => void;
  readonly tone?: 'surface' | 'hud';
  /** Id of the panel the tabs switch (`aria-controls`), or one panel id per tab. */
  readonly controls?: string | ((id: T) => string);
  /** Prefix of the tab ids; a generated one by default. */
  readonly idPrefix?: string;
}

export function tabId(prefix: string, id: string): string {
  return `${prefix}-tab-${id}`;
}

export function Tabs<T extends string>({
  label,
  items,
  value,
  onChange,
  tone = 'surface',
  controls,
  idPrefix,
}: TabsProps<T>) {
  const generated = useId();
  const prefix = idPrefix ?? generated;
  // Disabled tabs are skipped by the arrows. If `value` is not an enabled tab, the first enabled one keeps the tablist
  // in the Tab order.
  const enabled = items.filter((i) => i.disabled !== true).map((i) => i.id);
  const focusable = enabled.includes(value) ? value : enabled[0];
  return (
    <div
      className="rl-tabs"
      data-tone={tone}
      role="tablist"
      aria-label={label}
      onKeyDown={onTablistKey(enabled, focusable ?? value, onChange)}
    >
      {items.map((item) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            id={tabId(prefix, item.id)}
            type="button"
            role="tab"
            className="rl-tabs-tab"
            aria-selected={selected}
            aria-controls={typeof controls === 'function' ? controls(item.id) : controls}
            tabIndex={tabIndexOf(item.id === focusable)}
            disabled={item.disabled}
            data-testid={item.testId}
            onClick={() => onChange(item.id)}
          >
            <ItemBody item={item} />
          </button>
        );
      })}
    </div>
  );
}
