/** Kit v2 section for the icon set (UI redesign line A): every icon with its name. */
import { Icon } from './Icon.tsx';
import { ICON_NAMES } from './icons.ts';

export function KitSection() {
  return (
    <section className="kit-block" data-testid="kit-icon">
      <h2>Icon</h2>
      <ul className="kit-icons">
        {ICON_NAMES.map((name) => (
          <li key={name}>
            <Icon name={name} />
            <code>{name}</code>
          </li>
        ))}
      </ul>
    </section>
  );
}
