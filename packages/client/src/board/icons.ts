/**
 * Cell icons of the board (design system icon set, 24 px stroke icons): what a cell is when no building stands on
 * it. The base set is the Ukrainian board's; a skin with other symbols for its corners and events overrides by id
 * until packs carry their own icons.
 */
type Kind = 'start' | 'property' | 'event' | 'infra' | 'tax' | 'jail' | 'fair' | 'goToJail';

const PATHS: Readonly<Record<string, string>> = {
  a: '<path d="M12 7c-3-2-7 0-7 4.5S8 20 10 20c1 0 1.3-.6 2-.6s1 .6 2 .6c2 0 5-4 5-8.5S15 5 12 7z"/><path d="M12 7c0-2 1-3.5 3-4"/>',
  b: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M9 3c-1 1.5 1 2 0 4M12 3c-1 1.5 1 2 0 4"/>',
  c: '<path d="M12 3l4 2.3v4.6L12 12l-4-2.1V5.3z"/><path d="M8 12l4 2.2v4.5L8 21l-4-2.3v-4.5z"/><path d="M16 12l4 2.2v4.5L16 21l-4-2.3"/>',
  d: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
  e: '<path d="M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
  f: '<path d="M9 21V9l3-6 3 6v12"/><path d="M6 21h12M9 13h6"/>',
  rail: '<rect x="6" y="3" width="12" height="13" rx="3"/><path d="M6 11h12M9 20l-2 2M15 20l2 2"/>',
  port: '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M5 14a7 7 0 0 0 14 0M8 11h8"/>',
  power: '<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>',
  tel: '<path d="M12 9v12M7 21l5-12 5 12M9 16h6"/><path d="M8 3a7 7 0 0 0 0 8M16 3a7 7 0 0 1 0 8"/>',
  event:
    '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4 4v-4H6a2 2 0 0 1-2-2z"/><path d="M8 9h8M8 12h5"/>',
  tax: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  start: '<path d="M12 21V4"/><path d="M12 6h6l2 2-2 2h-6M12 12H6l-2 2 2 2h6"/>',
  jail: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  fair: '<path d="M3 10l9-6 9 6"/><path d="M5 10v10h14V10M9 20v-6h6v6"/>',
  goToJail: '<path d="M12 3v10M8 9l4 4 4-4"/><rect x="4" y="15" width="16" height="6" rx="2"/>',
  bottle: '<path d="M10 3h4v4l2 3v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10l2-3z"/><path d="M8 14h8"/>',
  pier: '<path d="M3 14h18M6 14v6M12 14v6M18 14v6"/><path d="M15 14V6l3 2-3 2"/>',
  boat: '<path d="M3 15h18l-3 5H6z"/><path d="M12 15V4l6 9h-6"/>',
  saw: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
  spiral: '<path d="M12 12a2 2 0 1 1 2 2 4 4 0 0 1-4-4 6 6 0 0 1 6-6 8 8 0 0 1 0 16"/>',
  mushroom: '<path d="M3 12a9 8 0 0 1 18 0z"/><path d="M9 12l-1 8h8l-1-8"/>',
  acorn: '<path d="M5 9a7 5 0 0 1 14 0z"/><path d="M6 9c0 6 3 9 6 12 3-3 6-6 6-12M12 4V2"/>',
  crystal: '<path d="M12 2l5 5v14H7V7z"/><path d="M7 7l5 3 5-3M12 10v11"/>',
  flame: '<path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 2-2 2-5 1-9z"/>',
  cloud: '<path d="M7 19a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5 1A3.5 3.5 0 0 1 17 19z"/>',
  star: '<path d="M12 3l2.6 5.8 6.2.7-4.6 4.2 1.3 6.2-5.5-3.2-5.5 3.2 1.3-6.2-4.6-4.2 6.2-.7z"/>',
  snail:
    '<circle cx="10" cy="11" r="6"/><path d="M10 11a2 2 0 1 1 2 2M3 20h14c3 0 4-2 4-5V8M19 5l2 3 1-3"/>',
  drop: '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>',
  harp: '<path d="M6 21V4c6 0 6 5 12 4-1 6-5 10-12 13zM10 6v12M14 8v7"/>',
  letter: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 7 9-7"/>',
  arch: '<path d="M5 21V11a7 7 0 0 1 14 0v10M9 21v-9a3 3 0 0 1 6 0v9"/>',
  moon: '<path d="M20 14A8.5 8.5 0 1 1 10 4a7 7 0 0 0 10 10z"/>',
  mallet: '<rect x="4" y="4" width="14" height="7" rx="2"/><path d="M11 11v10"/>',
  slide: '<path d="M5 21V4c6 1 5 14 15 14M5 11h5"/>',
  leaf: '<path d="M5 19C4 9 10 4 20 4c0 10-5 16-15 15zM5 19l9-9"/>',
  rocket:
    '<path d="M12 3c3 2.5 4 6 4 9l-1.5 4h-5L8 12c0-3 1-6.5 4-9z"/><path d="M8 12l-3 5 4-1M16 12l3 5-4-1M12 19v2"/>',
  rover:
    '<path d="M4 14h16v-3l-4-4H8l-4 4z"/><circle cx="8" cy="17" r="2.5"/><circle cx="16" cy="17" r="2.5"/>',
  balloon: '<circle cx="12" cy="9" r="6"/><path d="M12 15l-2 2h4zM12 17c-3 2 3 3 0 5"/>',
  planet:
    '<circle cx="12" cy="12" r="5"/><path d="M7.5 14.5c-4 3-5 5-2 5 4 0 15-9 15-13 0-2-2-1.5-5 .5"/>',
  panel: '<path d="M6 4h12l3 11H3z"/><path d="M12 4v16M4.5 9.5h15M8 20h8"/>',
  lift: '<rect x="7" y="7" width="10" height="10" rx="3"/><path d="M12 2v5M12 17v5"/>',
  beacon:
    '<path d="M12 10l-3 11h6z"/><circle cx="12" cy="7" r="2"/><path d="M6 3a6 6 0 0 0 0 8M18 3a6 6 0 0 1 0 8"/>',
  drone:
    '<path d="M3 6h7M14 6h7M6.5 6v4M17.5 6v4M5 10h14v3H5z"/><rect x="9" y="16" width="6" height="5"/>',
  teapot:
    '<path d="M6 10h10v6a4 4 0 0 1-4 4h-2a4 4 0 0 1-4-4z"/><path d="M6 14l-4-4M16 12h3a2 2 0 0 1 0 5h-3M8 10a3 3 0 0 1 6 0M11 7V5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2.5"/>',
  butterfly:
    '<path d="M12 11C10 5 4 3 3 6s2 6 9 6M12 11c2-6 8-8 9-5s-2 6-9 6M12 12c-5 0-7 3-6 6s5 1 6-4M12 12c5 0 7 3 6 6s-5 1-6-4M12 9v10"/>',
  cog: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.7 2.7M16.3 16.3L19 19M5 19l2.7-2.7M16.3 7.7L19 5"/>',
  airship:
    '<path d="M2 10c2-4 5-5 9-5s7 1 9 5c-2 4-5 5-9 5s-7-1-9-5z"/><path d="M8 15v4h6v-4M19 8l3-3v10l-3-3"/>',
  pipes: '<path d="M4 20v-8h3v8M10.5 20V4h3v16M17 20V9h3v11M3 20h18"/>',
  gondola: '<path d="M3 6l18-3M12 4.5V9M6 9h12v7a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3zM6 14h12"/>',
  boiler:
    '<circle cx="12" cy="13" r="6.5"/><path d="M12 13l2.5-2.5M10 7V3h4v4M7 18l-2 3M17 18l2 3"/>',
  bridge: '<path d="M4 20V8M20 20V8M2 20h20M4 14l7-6M20 14l-7-6"/>',
  tubes: '<path d="M5 21V9a4 4 0 0 1 8 0v6a3 3 0 0 0 6 0V3M3 17h4M17 7h4"/>',
  key: '<circle cx="8" cy="7" r="4"/><circle cx="16" cy="7" r="4"/><path d="M12 8v13"/>',
  capsule: '<rect x="3" y="8" width="18" height="8" rx="4"/><path d="M8.5 8v8M15.5 8v8"/>',
  oilcan: '<path d="M8 20h12l-3-9h-6zM11 11V8h6v3M9.5 14L3 7"/><path d="M3 11v2"/>',
  spanner: '<path d="M20 5l-3 3-2-2 3-3a5 5 0 0 0-6 6l-8 8a2.1 2.1 0 0 0 3 3l8-8a5 5 0 0 0 5-7z"/>',
  gears:
    '<circle cx="8" cy="15" r="4"/><circle cx="16.5" cy="7.5" r="3"/><path d="M8 9v2M8 19v2M2 15h2M12 15h2M16.5 2.5v2M16.5 10.5v2M11.5 7.5h2M19.5 7.5h2"/>',
  shell:
    '<path d="M12 20L4 13a8.5 8.5 0 0 1 16 0z"/><path d="M12 20V5M12 20L7.5 7M12 20l4.5-13M9 20h6"/>',
  coral:
    '<path d="M12 21V11M12 16c-4 0-6-2-6-6V7M12 14c4 0 6-2 6-6V5M12 11c0-3-2-3-2-7M6 11L3 9M18 9l3 1"/>',
  kelp: '<path d="M12 21c-3-3 3-6 0-9s3-6 0-9"/><path d="M11 17c-3 0-5-1-6-4 3 0 5 1 6 4zM13 11c3 0 5-1 6-4-3 0-5 1-6 4z"/>',
  geyser: '<path d="M4 21l4-7h8l4 7z"/><path d="M12 11V3M9 10c0-3-1-4-3-5M15 10c0-3 1-4 3-5"/>',
  pearl:
    '<path d="M3 13c2 5 5 7 9 7s7-2 9-7z"/><circle cx="12" cy="8" r="4.5"/><path d="M10.5 7.5A2 2 0 0 1 12 6"/>',
  turbine:
    '<circle cx="12" cy="9" r="2"/><path d="M12 7c-1-2-1-4 1-5 1 2 1 4-1 5zM10.3 10c-1 2-3 3-5 2.5 1-2 3-3 5-2.5zM13.7 10c2-.5 4 .5 5 2.5-2 .5-4-.5-5-2.5zM12 12v9M8 21h8"/>',
  hoist: '<path d="M12 2v6M5 21v-6a7 7 0 0 1 14 0v6zM5 15h14M9 5l3-3 3 3"/>',
  bubbles:
    '<circle cx="9" cy="15" r="5.5"/><circle cx="17" cy="8" r="3"/><circle cx="10" cy="4.5" r="1.8"/>',
  submarine:
    '<rect x="2" y="10" width="17" height="9" rx="4.5"/><path d="M9 10V6h4v4M11 6V3h3M19 14.5h2M22 11v7"/><circle cx="8" cy="14.5" r="1.2"/>',
  hatch:
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>',
  anglerfish:
    '<path d="M4 15c2-4 5-5 8-5s5 2 6 5c-1 3-3 5-6 5s-6-1-8-5zM18 15l4-4v8z"/><path d="M11 10c0-4-2-6-6-5"/><circle cx="4" cy="6.5" r="1.8"/>',
  helmet:
    '<circle cx="12" cy="10" r="7.5"/><circle cx="12" cy="10" r="3.5"/><path d="M5 17l-1 4h16l-1-4"/>',
  tent: '<path d="M12 3C10 8 7 10 3 11h18c-4-1-7-3-9-8z"/><path d="M5 11v10h14V11M12 3v8M10 21v-5h4v5"/>',
  current:
    '<path d="M3 7h9a3 3 0 1 0-3-3M3 12h16M16 8.5l4 3.5-4 3.5M3 17h7a2.5 2.5 0 1 1-2.5 2.5"/>',
  dish: '<path d="M4 9a9 9 0 0 0 11 11z"/><path d="M10 14l4-4M9 21H5M15 4a5 5 0 0 1 5 5"/>',
};

const INFRA = ['rail', 'port', 'power', 'tel'] as const;

/** Symbols of a skin that differ from the base set, by the base icon's name (neutral-skin.md, artboard B02; З543). */
const BY_SKIN: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  island: { start: 'pier', event: 'bottle', jail: 'boat', fair: 'saw', goToJail: 'spiral' },
  fantasy: {
    a: 'mushroom',
    b: 'acorn',
    c: 'crystal',
    d: 'flame',
    e: 'cloud',
    f: 'star',
    rail: 'snail',
    port: 'drop',
    power: 'harp',
    tel: 'letter',
    start: 'arch',
    event: 'leaf',
    jail: 'moon',
    fair: 'mallet',
    goToJail: 'slide',
  },
  space: {
    a: 'rover',
    b: 'mushroom',
    c: 'crystal',
    d: 'balloon',
    e: 'tel',
    f: 'planet',
    rail: 'panel',
    port: 'lift',
    power: 'beacon',
    tel: 'drone',
    start: 'rocket',
    event: 'dish',
    jail: 'power',
    fair: 'saw',
    goToJail: 'spiral',
  },
  steam: {
    a: 'teapot',
    b: 'clock',
    c: 'butterfly',
    d: 'cog',
    e: 'airship',
    f: 'pipes',
    rail: 'gondola',
    port: 'boiler',
    power: 'bridge',
    tel: 'tubes',
    start: 'key',
    event: 'capsule',
    jail: 'oilcan',
    fair: 'spanner',
    goToJail: 'gears',
  },
  reef: {
    a: 'shell',
    b: 'coral',
    c: 'port',
    d: 'kelp',
    e: 'geyser',
    f: 'pearl',
    rail: 'turbine',
    port: 'hoist',
    power: 'bubbles',
    tel: 'submarine',
    start: 'hatch',
    event: 'anglerfish',
    jail: 'helmet',
    fair: 'tent',
    goToJail: 'current',
  },
};

/** Icon name of a cell: its kind, the group of an object, or the `nth` infrastructure cell along the road. */
export function cellIcon(kind: Kind, group: string | null, nth: number, skinId?: string): string {
  const base =
    kind === 'property'
      ? (group ?? 'a').toLowerCase()
      : kind === 'infra'
        ? (INFRA[nth % INFRA.length] ?? 'rail')
        : kind;
  return (skinId === undefined ? undefined : BY_SKIN[skinId]?.[base]) ?? base;
}

/** A 24 × 24 SVG of the icon, stroked in `color` (0xrrggbb). */
export function iconSvg(name: string, color: number): string {
  const body = PATHS[name];
  if (body === undefined) throw new Error(`no board icon «${name}»`);
  const stroke = `#${color.toString(16).padStart(6, '0')}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}
