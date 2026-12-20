/**
 * Design tokens of design system v1.1 (artifact DogUm4gciDv5NZgayfMRyV; `tokens.json` here is a verbatim copy of its
 * tokens file). Components take values only from here or from the CSS variables in `tokens.css`, which is generated
 * from the same file (`pnpm --filter @rollisle/client tokens`) and checked by a test.
 */
import source from './tokens.json';

interface Token {
  readonly name: string;
  readonly value: string;
}
interface TypeStyle {
  readonly name: string;
  readonly fontSize: string;
  readonly lineHeight: string;
  readonly fontWeight: number;
}

const colorList: readonly Token[] = source.color.tokens;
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

export const colors = byName(colorList);
export const space = byName(source.spacing.tokens);
export const radius = byName(source.radius.tokens);
export const shadow = byName(source.shadow.tokens);
export const timing = byName(source.timing.tokens);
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

/** `tokens.css`: every token as a CSS variable on :root, type styles as `font` shorthands. */
export function tokensCss(): string {
  const lines: string[] = [];
  const add = (name: string, value: string): void => {
    lines.push(`  --${name}: ${value};`);
  };
  for (const [k, v] of Object.entries(colors)) add(k, v);
  for (const [k, v] of Object.entries(space)) add(k, v);
  for (const [k, v] of Object.entries(radius)) add(k, v);
  for (const [k, v] of Object.entries(shadow)) add(k, v);
  for (const [k, v] of Object.entries(timing)) add(k, v);
  for (const [k, v] of Object.entries(fontFamilies)) add(`font-${k}`, v);
  for (const s of typeStyles) {
    add(
      `text-${s.name}`,
      `${s.fontWeight} ${toRem(s.fontSize)}/${toRem(s.lineHeight)} var(--font-${s.family})`,
    );
  }
  return [
    `/* Generated from tokens.json by \`pnpm --filter @rollisle/client tokens\`. Do not edit. */`,
    ':root {',
    ...lines,
    '}',
    '',
  ].join('\n');
}
