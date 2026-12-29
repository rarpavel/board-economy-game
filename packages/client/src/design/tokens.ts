/**
 * Design tokens v2 («Глина і мед 2.0», UI redesign plan stage 0), grown from design system v1.1 (artifact
 * DogUm4gciDv5NZgayfMRyV): every v1 name keeps its value. Colors come in two layers: primitives (the raw palette) and
 * semantic roles, whose value is either its own or a `{name}` reference to another color (a CSS `var(--name)`).
 * Components take values only from here or from the CSS variables in `tokens.css`, which is generated from the same
 * file (`pnpm --filter @rollisle/client tokens`) and checked by a test.
 */
import source from './tokens.json';

interface Token {
  readonly name: string;
  readonly value: string;
  /** The value in the dark theme (З920); without it both themes share `value`. */
  readonly dark?: string | undefined;
}
export type ColorLayer = 'primitive' | 'semantic';
interface ColorToken extends Token {
  readonly layer: string;
}
interface TypeStyle {
  readonly name: string;
  readonly fontSize: string;
  readonly lineHeight: string;
  readonly fontWeight: number;
}

const colorList: readonly ColorToken[] = source.color.tokens;
const REF = /^\{([a-z0-9-]+)\}$/;
const typeGroups: readonly {
  readonly family: string;
  readonly styles: readonly TypeStyle[];
}[] = source.type.groups;

const byName = (list: readonly Token[]): Readonly<Record<string, string>> =>
  Object.fromEntries(list.map((t) => [t.name, t.value]));

/** Self-hosted variable fonts (@fontsource-variable, OFL-1.1) go first; the token stack follows as a fallback. */
const SELF_HOSTED: Readonly<Record<string, string>> = {
  display: "'Unbounded Variable'",
  ui: "'Manrope Variable'",
};

/** Raw values as written: a hex, an rgba() or a `{name}` reference. */
const colorSource = byName(colorList);

function resolve(name: string, seen: readonly string[] = []): string {
  const v = colorSource[name];
  if (v === undefined) throw new Error(`unknown color token ${[...seen, name].join(' → ')}`);
  const ref = REF.exec(v)?.[1];
  if (ref === undefined) return v;
  if (seen.includes(ref)) throw new Error(`color token cycle ${[...seen, name, ref].join(' → ')}`);
  return resolve(ref, [...seen, name]);
}

/** Every color by name, references resolved to the final value (PixiJS and contrast tests read these). */
export const colors: Readonly<Record<string, string>> = Object.fromEntries(
  colorList.map((t) => [t.name, resolve(t.name)]),
);
/** The name a semantic color points at, or undefined for a color with its own value. */
export function colorRef(name: string): string | undefined {
  return REF.exec(colorSource[name] ?? '')?.[1];
}
/** Names of the colors of one layer, in file order. */
export function colorLayer(layer: ColorLayer): readonly string[] {
  return colorList.filter((t) => t.layer === layer).map((t) => t.name);
}
export const space = byName(source.spacing.tokens);
export const radius = byName(source.radius.tokens);
export const shadow = byName(source.shadow.tokens);
export const timing = byName(source.timing.tokens);
export const elevation = byName(source.elevation.tokens);
export const size = byName(source.size.tokens);
export const zIndex = byName(source.z.tokens);
/** Two-stop fills of the clay-and-honey surfaces (re-audit r3 u5 M4); their colors live on :root only, so the resolved
 * value inherits correctly. */
export const gradient = byName(source.gradient.tokens);
/** Layout breakpoints in CSS px. TS only: CSS custom properties do not work inside @media. */
export const breakpoint: Readonly<Record<string, number>> = Object.fromEntries(
  source.breakpoint.tokens.map((t) => [t.name, Number.parseInt(t.value, 10)]),
);
export function bp(name: string): number {
  const v = breakpoint[name];
  if (v === undefined) throw new Error(`unknown breakpoint ${name}`);
  return v;
}
export const fontFamilies: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(source.type.families).map(([k, stack]) => [
    k,
    SELF_HOSTED[k] === undefined ? stack : `${SELF_HOSTED[k]}, ${stack}`,
  ]),
);
export const typeStyles: readonly (TypeStyle & { readonly family: string })[] = typeGroups.flatMap(
  (g) => g.styles.map((s) => ({ ...s, family: g.family })),
);

/** Player N (1–5) background and the only text color allowed on it (Z11). */
export interface PlayerColor {
  readonly fill: string;
  readonly on: string;
}
export const PLAYER_COUNT = 5;
export function playerColor(n: number): PlayerColor {
  const fill = colors[`player-${n}`];
  const on = colors[`player-${n}-on`];
  if (fill === undefined || on === undefined) throw new Error(`no player color ${n}`);
  return { fill, on };
}

export function color(name: string): string {
  const v = colors[name];
  if (v === undefined) throw new Error(`unknown color token ${name}`);
  return v;
}

/** A `#rrggbb` token as a number, for PixiJS. */
export function colorNumber(name: string): number {
  const v = color(name);
  if (!/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`color token ${name} is not #rrggbb`);
  return Number.parseInt(v.slice(1), 16);
}

/** `16px` → `1rem`: type follows the root size, which the text scale sets (issue 107, WCAG 1.4.4). */
export function toRem(px: string): string {
  const m = /^(\d+(?:\.\d+)?)px$/.exec(px);
  if (m === null) return px;
  return `${Number((Number(m[1]) / 16).toFixed(4))}rem`;
}

/** Tokens whose value the dark theme changes: colors, shadows and fills. Nothing else may differ between themes. */
const themed: readonly Token[] = [
  ...colorList,
  ...source.shadow.tokens,
  ...source.elevation.tokens,
  ...source.gradient.tokens,
];
/** Every color of the dark theme, references resolved (contrast tests read these; the board keeps `colors`). */
export function darkColors(): Readonly<Record<string, string>> {
  const at = (name: string): string => {
    const own = colorList.find((t) => t.name === name)?.dark;
    const ref = colorRef(name);
    return own ?? (ref === undefined ? color(name) : at(ref));
  };
  return Object.fromEntries(colorList.map((t) => [t.name, at(t.name)]));
}

/** Cascade layers of the app's stylesheets, weakest first (UI redesign stage 0). Every stylesheet outside src/design
 * wraps its rules in one of them; unlayered rules would beat them all. */
export const CSS_LAYERS = ['base', 'components', 'features', 'overrides'] as const;

/** `tokens.css`: every token as a CSS variable on :root, type styles as `font` shorthands, then the dark theme's values. */
export function tokensCss(): string {
  const lines: string[] = [];
  const add = (name: string, value: string): void => {
    lines.push(`  --${name}: ${value};`);
  };
  for (const t of colorList) {
    const ref = REF.exec(t.value)?.[1];
    add(t.name, ref === undefined ? t.value : `var(--${ref})`);
  }
  for (const [k, v] of Object.entries(space)) add(k, v);
  for (const [k, v] of Object.entries(radius)) add(k, v);
  for (const [k, v] of Object.entries(shadow)) add(k, v);
  for (const [k, v] of Object.entries(timing)) add(k, v);
  for (const [k, v] of Object.entries(elevation)) add(k, v);
  for (const [k, v] of Object.entries(size)) add(k, v);
  for (const [k, v] of Object.entries(zIndex)) add(k, v);
  for (const [k, v] of Object.entries(gradient)) add(k, v);
  for (const [k, v] of Object.entries(fontFamilies)) add(`font-${k}`, v);
  for (const s of typeStyles) {
    add(
      `text-${s.name}`,
      `${s.fontWeight} ${toRem(s.fontSize)}/${toRem(s.lineHeight)} var(--font-${s.family})`,
    );
  }
  return [
    `/* Generated from tokens.json by \`pnpm --filter @rollisle/client tokens\`. Do not edit. */`,
    `/* Cascade layers, weakest first. This file loads before every other stylesheet, so the order holds. */`,
    `@layer ${CSS_LAYERS.join(', ')};`,
    ':root {',
    ...lines,
    '}',
    `/* Dark values: settings/theme.ts sets data-theme. Board colors stay. */`,
    `:root[data-theme='dark'] {`,
    '  color-scheme: dark;',
    ...themed.flatMap((t) => (t.dark === undefined ? [] : [`  --${t.name}: ${t.dark};`])),
    '}',
    '',
  ].join('\n');
}
