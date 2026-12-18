/**
 * #117 decision 3 (neutral-skin.md §7, spec §15): no pack text uses the classic board game's names or their literal
 * Ukrainian translations («Залізниця» stays: spec §15 names it for the ua pack). Houses and hotels are checked on
 * stage names only: «Chocolate House» is a place, not a stage.
 */
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SkinManifest } from './manifest.ts';
import { listPacks, readPack } from './pack.ts';

const PACKS = fileURLToPath(new URL('../packs', import.meta.url));

/** Case-insensitive patterns on every UK and EN string. */
const FORBIDDEN: readonly RegExp[] = [
  /monopol/i,
  /opoly\b/i,
  /\bjail\b/i,
  /just visiting/i,
  /free parking/i,
  /\bchance\b/i,
  /community chest/i,
  /income tax/i,
  /luxury tax/i,
  /railroad/i,
  /electric company/i,
  /water works/i,
  /boardwalk/i,
  /park place/i,
  /монопол/i,
  /в['’ʼ]язниц/i,
  /тюрм/i,
  /просто в гостях/i,
  /безкоштовн[аеі] (стоянк|паркуванн|парковк)/i,
  /(^|[^\p{L}])шанс/iu,
  /громадськ[аої] скарбниц/i,
  /скарбниц[яі] громади/i,
  /прибутковий податок/i,
  /податок на прибуток/i,
  /податок на розкіш/i,
  /електрокомпані/i,
  /електричн[аі] компані/i,
  /водогін/i,
  /водоканал/i,
];
/** The corner «Go» as a name: the whole text, upper case, or «pass Go» (title-case «Time to Go Home» is ordinary). */
const GO = { test: (s: string): boolean => /^go$|\bpass go\b/i.test(s) || /\bGO\b/.test(s) };
const STAGE_FORBIDDEN = /house|hotel|будин|готел/i;

function strings(m: SkinManifest): string[] {
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v !== null && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk({
    cells: m.cells,
    stageNames: m.stageNames,
    locales: m.locales,
    terms: m.terms,
    groups: m.groups,
    corners: m.corners,
    cards: m.cards,
    roles: m.roles,
    currency: m.currency,
  });
  return out;
}

describe('forbidden words (#117, neutral-skin §7)', () => {
  it.each(listPacks(PACKS))('%s uses none of them', (dir) => {
    const m = SkinManifest.parse(readPack(dir).manifest);
    const hits = strings(m).filter((s) => FORBIDDEN.some((re) => re.test(s)) || GO.test(s));
    expect(hits).toEqual([]);
    const stages = [
      ...m.stageNames,
      ...['1', '2', '3'].flatMap((n) => [m.locales.en?.[`stage.${n}`] ?? '']),
    ];
    expect(stages.filter((s) => STAGE_FORBIDDEN.test(s))).toEqual([]);
  });

  it('catches a classic name', () => {
    expect(FORBIDDEN.some((re) => re.test('Free Parking'))).toBe(true);
    expect(FORBIDDEN.some((re) => re.test('Просто в гостях'))).toBe(true);
    expect(FORBIDDEN.some((re) => re.test('Твій шанс'))).toBe(true);
    expect(FORBIDDEN.some((re) => re.test('Вʼязниця'))).toBe(true);
    expect(GO.test('Go')).toBe(true);
    expect(GO.test('Collect 200 as you pass Go')).toBe(true);
    expect(GO.test('Good deal')).toBe(false);
    expect(GO.test('Time to Go Home')).toBe(false);
  });
});
