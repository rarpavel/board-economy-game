/**
 * Sizes of the dice layer in canvas px (motion-engine-requirements item 4): the 600 px board canvas shows about 328 px wide on a
 * 360×640 phone (×0.55, page padding included), so the die stays ≥ 32 px and the sum text ≥ 14 px there. No PixiJS import: e2e reads these too.
 */
export const DIE_PX = 60;
export const SUM_FONT_PX = 26;
/** What a 360×640 phone must see at least, in CSS px. */
export const MIN_DIE_CSS_PX = 32;
export const MIN_SUM_CSS_PX = 14;
