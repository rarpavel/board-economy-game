/**
 * Kit v2 (UI redesign stage 0): the tokens of «Глина і мед 2.0» as swatches, so a new value is seen before any screen
 * uses it. Colors in two layers (primitives, semantic roles), radii, elevations, button lips. Not in the visual
 * baselines of e2e/ui-kit.e2e.ts, which cover the component blocks only.
 */
import { colorLayer, colorRef, elevation, radius } from '../design/tokens.ts';

function Swatch({ name }: { readonly name: string }) {
  const ref = colorRef(name);
  return (
    <li className="kit-swatch">
      <span className="chip" style={{ background: `var(--${name})` }} />
      <code>{name}</code>
      {ref !== undefined && <code className="ref">→ {ref}</code>}
    </li>
  );
}

export function KitTokens() {
  return (
    <section data-testid="kit-tokens" className="kit-block">
      {(['primitive', 'semantic'] as const).map((layer) => (
        <ul key={layer} className="kit-swatches" aria-label={layer}>
          {colorLayer(layer).map((name) => (
            <Swatch key={name} name={name} />
          ))}
        </ul>
      ))}
      <ul className="kit-swatches" aria-label="radius">
        {Object.keys(radius)
          .filter((name) => name.startsWith('r-'))
          .map((name) => (
            <li key={name} className="kit-swatch">
              <span className="chip" style={{ borderRadius: `var(--${name})` }} />
              <code>{name}</code>
            </li>
          ))}
      </ul>
      <ul className="kit-swatches" aria-label="elevation">
        {Object.keys(elevation).map((name) => (
          <li key={name} className="kit-swatch">
            <span className="chip" style={{ boxShadow: `var(--${name})` }} />
            <code>{name}</code>
          </li>
        ))}
      </ul>
    </section>
  );
}
