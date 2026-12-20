/** One inline SVG sprite for the icon set: a hidden <svg> of <symbol>s, added to the document once, used by <Icon>. */
import { ICON_NAMES, ICON_PATHS, type IconName } from './icons.ts';

const STROKE =
  'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';

export const SPRITE_ID = 'rl-icon-sprite';

export function symbolId(name: IconName): string {
  return `rl-i-${name}`;
}

/** The sprite markup. Stroke attributes sit on a <g> inside each symbol: <use> clones do not inherit from the sprite root. */
export function spriteMarkup(): string {
  const symbols = ICON_NAMES.map(
    (name) =>
      `<symbol id="${symbolId(name)}" viewBox="0 0 24 24"><g ${STROKE}>${ICON_PATHS[name]}</g></symbol>`,
  ).join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" id="${SPRITE_ID}" aria-hidden="true" focusable="false"` +
    ` style="position:absolute;width:0;height:0;overflow:hidden">` +
    `${symbols}</svg>`
  );
}

/** Adds the sprite to `doc.body` unless it is already there. Safe to call on every render; no-op without a DOM. */
export function ensureIconSprite(doc: Document | undefined = globalThis.document): void {
  if (!doc?.body || doc.getElementById(SPRITE_ID)) return;
  const holder = doc.createElement('div');
  holder.innerHTML = spriteMarkup();
  const sprite = holder.firstElementChild;
  if (sprite) doc.body.prepend(sprite);
}
